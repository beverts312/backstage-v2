import { NotFoundError } from '@backstage/errors';
import {
  RingEventKind,
  RingHistoryEvent,
  RingRecordedEvent,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { RingHistory } from './RingHistory';
import { RingStore } from './RingStore';

const KINDS: RingEventKind[] = ['motion', 'motion', 'motion', 'ding', 'live'];
const START = Date.parse('2026-12-01T00:00:00Z');

/** Always the same numbers, from 0 to 1. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const event = (
  deviceId: string,
  number: number,
  seconds: number,
  kind: RingEventKind = 'motion',
): RingRecordedEvent => ({
  id: `${deviceId}-${number}`,
  deviceId,
  kind,
  start: new Date(START + seconds * 1000).toISOString(),
  end: new Date(START + (seconds + 20) * 1000).toISOString(),
});

function setup(
  events: Record<string, RingRecordedEvent[]>,
  options: { pageSize?: number; seen?: object[] } = {},
) {
  const { pageSize = 7, seen = [] } = options;
  const listEvents = jest.fn(
    async (id: string, { cursor }: { cursor?: string } = {}) => {
      if (!events[id]) {
        throw new NotFoundError('gone');
      }
      const sorted = [...events[id]].sort((a, b) =>
        a.start > b.start ? -1 : 1,
      );
      const from = Number(cursor ?? 0);
      const next = from + pageSize;
      return {
        events: sorted.slice(from, next),
        ...(next < sorted.length && { nextCursor: String(next) }),
      };
    },
  );
  const history = new RingHistory({
    ring: { listEvents } as Partial<RingService> as RingService,
    store: {
      listDetections: async () => seen,
    } as Partial<RingStore> as RingStore,
  });
  const readAll = async (ids: string[], kind?: RingEventKind) => {
    const pages: RingHistoryEvent[][] = [];
    let cursor: string | undefined;
    do {
      const page = await history.list(ids, { kind, cursor });
      pages.push(page.items);
      cursor = page.nextCursor;
    } while (cursor && pages.length < 500);
    return pages;
  };
  return { history, listEvents, readAll };
}

describe('RingHistory', () => {
  it.each([1, 2, 3, 4, 5, 6])(
    'has every event of all devices once and in order (%s)',
    async seed => {
      const next = random(seed);
      const events: Record<string, RingRecordedEvent[]> = {};
      for (const id of ['a', 'b', 'c', 'quiet', 'none']) {
        const count = { quiet: 2, none: 0 }[id] ?? Math.floor(next() * 150);
        events[id] = Array.from({ length: count }, (_, i) =>
          // Some have the same time.
          event(
            id,
            i,
            Math.floor(next() * 300),
            KINDS[Math.floor(next() * KINDS.length)],
          ),
        );
      }
      const pageSize = 2 + Math.floor(next() * 30);
      const { readAll } = setup(events, { pageSize });
      const ids = Object.keys(events);
      for (const kind of [undefined, 'ding'] as const) {
        const expected = ids
          .flatMap(id => events[id])
          .filter(item => !kind || item.kind === kind)
          .map(item => `${item.start} ${item.id}`)
          .sort()
          .reverse();
        const pages = await readAll(ids, kind);
        expect(pages.flat().map(item => `${item.start} ${item.id}`)).toEqual(
          expected,
        );
        expect(pages.every(page => page.length <= 25)).toBe(true);
      }
      expect((await readAll(['b'])).flat()).toHaveLength(events.b.length);
    },
  );

  it('gives a page in time, also if what is asked for is far back', async () => {
    const { history, listEvents } = setup({
      a: [
        ...Array.from({ length: 99 }, (_, i) => event('a', i, 100 + i)),
        event('a', 99, 1, 'ding'),
      ],
    });
    const page = await history.list(['a'], { kind: 'ding' });
    expect(page.items).toEqual([]);
    expect(page.nextCursor).toBeDefined();
    expect(listEvents).toHaveBeenCalledTimes(5);
  });

  it('only asks for what a page needs, and once for all who look', async () => {
    const { history, listEvents } = setup(
      {
        busy: Array.from({ length: 200 }, (_, i) => event('busy', i, 1000 + i)),
        quiet: Array.from({ length: 90 }, (_, i) => event('quiet', i, i)),
      },
      { pageSize: 30 },
    );
    const pages = await Promise.all([
      history.list(['busy', 'quiet']),
      history.list(['busy', 'quiet']),
    ]);
    expect(pages[0]).toEqual(pages[1]);
    expect(pages[0].items.every(({ deviceId }) => deviceId === 'busy')).toBe(
      true,
    );
    expect(listEvents).toHaveBeenCalledTimes(2);
  });

  it('says what was seen, only for motion around that time', async () => {
    const at = (seconds: number) => new Date(START + seconds * 1000);
    const { history } = setup(
      {
        a: [event('a', 1, 100), event('a', 2, 200), event('a', 3, 100, 'ding')],
        b: [event('b', 1, 100)],
      },
      {
        seen: [
          { deviceId: 'a', at: at(97), detection: 'person' },
          { deviceId: 'a', at: at(110), detection: 'vehicle' },
          { deviceId: 'a', at: at(115), detection: 'person' },
          { deviceId: 'a', at: at(150), detection: 'animal' },
        ],
      },
    );
    const { items } = await history.list(['a', 'b']);
    expect(
      Object.fromEntries(items.map(({ id, detections }) => [id, detections])),
    ).toEqual({
      'a-1': ['person', 'vehicle'],
      'a-2': [],
      'a-3': [],
      'b-1': [],
    });
  });

  it('leaves out a device that was just removed, unless it is the only one', async () => {
    const { history } = setup({ a: [event('a', 1, 1)] });
    expect((await history.list(['gone', 'a'])).items).toHaveLength(1);
    await expect(history.list(['gone'])).rejects.toThrow('gone');
  });

  it.each(['x', btoa('{}'), btoa('{"before":[1,2],"pages":{}}')])(
    'refuses a cursor that it did not make: %s',
    async cursor => {
      const { history } = setup({ a: [] });
      await expect(history.list(['a'], { cursor })).rejects.toThrow(
        'Invalid cursor',
      );
    },
  );
});

import { InputError, NotFoundError } from '@backstage/errors';
import {
  RingEventKind,
  RingHistoryEvent,
  RingHistoryPage,
  RingRecordedEvent,
} from '@beverts312/backstage-plugin-ring-common';
import {
  RingEventPage,
  RingService,
} from '@beverts312/backstage-plugin-ring-node';
import { RingStore } from './RingStore';

const PAGE_SIZE = 25;
/** How often to ask for more of the same device before giving a page that isn't full. */
const MAX_ROUNDS = 5;
const CACHE_MS = 10_000;
/** The motion can be a little before or after the recording starts. */
const SLACK_MS = 10_000;

type Key = [start: string, id: string];

/** Where the next page starts. */
interface Cursor {
  /** Only what is older than this. Undefined if nothing was shown yet. */
  before?: Key;
  /** Ring's cursors by device, or null for its first page. A device that is done isn't there. */
  pages: Record<string, string | null>;
}

interface LoadedPage extends RingEventPage {
  cursor: string | null;
}

const keyOf = ({ start, id }: RingRecordedEvent): Key => [start, id];
/** Whether `a` is newer than `b`. All times are ISO 8601 in UTC, so sort as text. */
const isNewer = (a: Key, b: Key) => (a[0] === b[0] ? a[1] > b[1] : a[0] > b[0]);

function readCursor(text: string): Cursor {
  try {
    const { before, pages } = JSON.parse(
      Buffer.from(text, 'base64url').toString('utf8'),
    );
    if (
      (before === undefined ||
        (Array.isArray(before) &&
          before.length === 2 &&
          before.every(value => typeof value === 'string'))) &&
      Object.values(pages).every(
        value => value === null || typeof value === 'string',
      )
    ) {
      return { before: before as Key | undefined, pages };
    }
  } catch {
    // Not one of ours.
  }
  throw new InputError('Invalid cursor');
}

/**
 * The events of one or more devices in one list, the latest first. Ring only has a list for
 * each device, whose pages have a size of their own.
 */
export class RingHistory {
  /** So that several open pages that reload don't each ask Ring. */
  private readonly cache = new Map<string, Promise<RingEventPage>>();

  constructor(
    private readonly options: { ring: RingService; store: RingStore },
  ) {}

  async list(
    deviceIds: string[],
    filter: { kind?: RingEventKind; cursor?: string } = {},
  ): Promise<RingHistoryPage> {
    const { kind } = filter;
    const from = filter.cursor ? readCursor(filter.cursor) : undefined;
    const devices = deviceIds
      .filter(id => !from || Object.hasOwn(from.pages, id))
      .map(id => ({
        id,
        pages: [] as LoadedPage[],
        next: (from ? from.pages[id] : null) as string | null | undefined,
      }));
    /** What is loaded and wasn't on an earlier page. */
    const left = () =>
      [
        ...new Map(
          devices
            .flatMap(({ pages }) => pages.flatMap(({ events }) => events))
            .map(event => [event.id, event]),
        ).values(),
      ]
        .filter(event => !from?.before || isNewer(from.before, keyOf(event)))
        .sort((a, b) => (isNewer(keyOf(a), keyOf(b)) ? -1 : 1));
    const isWanted = (event: RingRecordedEvent) => !kind || event.kind === kind;
    const oldestOf = ({ pages }: (typeof devices)[number]) =>
      pages.flatMap(({ events }) => events).at(-1)?.start;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      // The events of a device's next page only matter if they can be before this one.
      const last = left().filter(isWanted)[PAGE_SIZE - 1]?.start ?? '';
      const behind = devices.filter(
        device =>
          device.next !== undefined && (oldestOf(device) ?? '~') >= last,
      );
      if (!behind.length) {
        break;
      }
      await Promise.all(
        behind.map(async device => {
          const cursor = device.next ?? null;
          const page = await this.load(device.id, cursor, deviceIds.length > 1);
          device.pages.push({ ...page, cursor });
          device.next = page.nextCursor;
        }),
      );
    }

    // Older than this, a device may have more that isn't loaded.
    const horizon = devices
      .filter(({ next }) => next !== undefined)
      .map(device => oldestOf(device) ?? '~')
      .sort()
      .at(-1);
    const items: RingRecordedEvent[] = [];
    let before = from?.before;
    let isMore = devices.some(({ next }) => next !== undefined);
    for (const event of left()) {
      if (items.length === PAGE_SIZE || (horizon && event.start <= horizon)) {
        isMore = true;
        break;
      }
      before = keyOf(event);
      if (isWanted(event)) {
        items.push(event);
      }
    }

    const page = { items: await this.addDetections(items) };
    if (!isMore) {
      return page;
    }
    const pages: Cursor['pages'] = {};
    for (const device of devices) {
      // The first page that still has something to show.
      const current = device.pages.find(({ events }) =>
        events.some(event => !before || isNewer(before, keyOf(event))),
      );
      const cursor = current ? current.cursor : device.next;
      if (cursor !== undefined) {
        pages[device.id] = cursor;
      }
    }
    return {
      ...page,
      nextCursor: Buffer.from(JSON.stringify({ before, pages })).toString(
        'base64url',
      ),
    };
  }

  private async load(
    deviceId: string,
    cursor: string | null,
    isOneOfMany: boolean,
  ): Promise<RingEventPage> {
    const key = JSON.stringify([deviceId, cursor]);
    let page = this.cache.get(key);
    if (!page) {
      page = this.options.ring.listEvents(deviceId, {
        ...(cursor !== null && { cursor }),
      });
      this.cache.set(key, page);
      const forget = () => this.cache.delete(key);
      page.then(() => setTimeout(forget, CACHE_MS).unref(), forget);
    }
    try {
      return await page;
    } catch (error) {
      // It was removed just now, which is no reason not to show the others.
      if (isOneOfMany && (error as Error).name === NotFoundError.name) {
        return { events: [] };
      }
      throw error;
    }
  }

  private async addDetections(
    events: RingRecordedEvent[],
  ): Promise<RingHistoryEvent[]> {
    const from = (event: RingRecordedEvent) =>
      new Date(event.start).getTime() - SLACK_MS;
    const to = (event: RingRecordedEvent) =>
      new Date(event.end).getTime() + SLACK_MS;
    const motions = events.filter(({ kind }) => kind === 'motion');
    const seen = motions.length
      ? await this.options.store.listDetections({
          deviceIds: [...new Set(motions.map(({ deviceId }) => deviceId))],
          from: new Date(Math.min(...motions.map(from))),
          to: new Date(Math.max(...motions.map(to))),
        })
      : [];
    return events.map(event => ({
      ...event,
      detections:
        event.kind === 'motion'
          ? [
              ...new Set(
                seen
                  .filter(
                    ({ deviceId, at }) =>
                      deviceId === event.deviceId &&
                      at.getTime() >= from(event) &&
                      at.getTime() <= to(event),
                  )
                  .map(({ detection }) => detection),
              ),
            ]
          : [],
    }));
  }
}

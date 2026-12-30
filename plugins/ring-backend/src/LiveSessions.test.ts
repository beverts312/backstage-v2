import { mockServices } from '@backstage/backend-test-utils';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { LiveSessions } from './LiveSessions';

const request = {
  user: 'user:default/a',
  deviceId: 'door',
  offer: 'offer',
  durationMs: 30_000,
};

describe('LiveSessions', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function create() {
    let count = 0;
    const ring = {
      startLive: jest.fn(async () => ({
        answer: 'answer',
        sessionUrl: `https://ring/${++count}`,
      })),
      endLive: jest.fn(async (_url: string) => {}),
    };
    const live = new LiveSessions({
      logger: mockServices.logger.mock(),
      ring: ring as Partial<RingService> as RingService,
    });
    return { live, ring };
  }

  it('ends one that a browser left open, and forgets it later', async () => {
    const { live, ring } = create();
    const { id } = await live.start(request);
    jest.advanceTimersByTime(34_999);
    expect(ring.endLive).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(ring.endLive.mock.calls).toEqual([['https://ring/1']]);
    expect(live.find(id, request.user, 'door')).toBeDefined();
    jest.advanceTimersByTime(25_000);
    expect(live.find(id, request.user, 'door')).toBeUndefined();
    await live.end(id, request.user);
    expect(ring.endLive).toHaveBeenCalledTimes(1);
  });

  it('ends all when the backend stops, also if Ring fails', async () => {
    const { live, ring } = create();
    ring.endLive.mockRejectedValueOnce(new Error('down'));
    await live.start(request);
    await live.start(request);
    await live.stop();
    expect(ring.endLive).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });
});

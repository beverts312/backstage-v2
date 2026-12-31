import { LiveSessions } from './LiveSessions';
import { ProviderConnection } from './ProviderConnection';

describe('LiveSessions', () => {
  const startLive = jest.fn(async () => ({
    answer: 'sdp',
    session: 's',
    durationMs: 30_000,
  }));
  const endLive = jest.fn(async () => {});
  const provider = { startLive, endLive } as Partial<ProviderConnection>;
  const request = {
    user: 'user:default/a',
    entityRef: 'device:default/x',
    provider: provider as ProviderConnection,
    deviceId: 'x',
    offer: 'o',
  };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  it('ends a session after its time, and can follow it a bit longer', async () => {
    const live = new LiveSessions();
    const { id } = await live.start(request);
    const isKnown = () => live.has(id, request.user, request.entityRef);
    await jest.advanceTimersByTimeAsync(34_000);
    expect(endLive).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(2_000);
    expect(endLive).toHaveBeenCalledWith('s');
    expect(isKnown()).toBe(true);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(isKnown()).toBe(false);
  });

  it('only knows a session of the same user and device', async () => {
    const live = new LiveSessions();
    const { id } = await live.start(request);
    expect(live.has(id, 'user:default/b', request.entityRef)).toBe(false);
    expect(live.has(id, request.user, 'device:default/y')).toBe(false);
    expect(live.has(undefined, request.user, request.entityRef)).toBe(false);
    await live.stop();
  });

  it('ends all when the backend stops, also one that starts then', async () => {
    const live = new LiveSessions();
    await live.start(request);
    await live.stop();
    expect(endLive).toHaveBeenCalledTimes(1);
    await live.start(request);
    expect(endLive).toHaveBeenCalledTimes(2);
  });
});

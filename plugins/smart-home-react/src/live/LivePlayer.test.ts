import {
  ASK_BEFORE_MS,
  LiveConnectionError,
  LivePlayer,
  LiveState,
  WATCH_MS,
} from './LivePlayer';
import { FakeConnection, installFakeWebRtc } from '../__testUtils__/webRtc';

describe('LivePlayer', () => {
  let restore: () => void;
  beforeEach(() => {
    jest.useFakeTimers();
    restore = installFakeWebRtc();
  });
  afterEach(() => {
    restore();
    jest.useRealTimers();
  });

  function create(durationMs = 60_000) {
    let count = 0;
    const api = {
      startLive: jest.fn(async (_id: string, _request: object) => ({
        id: `s${++count}`,
        answer: 'answer',
        durationMs,
      })),
      endLive: jest.fn(async (_id: string) => {}),
    };
    let state!: LiveState;
    const player = new LivePlayer({
      api,
      entityRef: 'door',
      stunServers: ['stun:x'],
      onChange: change => {
        state = change;
      },
    });
    const wait = (ms = 0) => jest.advanceTimersByTimeAsync(ms);
    return {
      api,
      player,
      wait,
      get: () => state,
      ended: () => api.endLive.mock.calls.map(([id]) => id),
      keys: () => state.videos.map(({ key }) => key),
      play: async () => {
        await wait();
        player.handlePlaying(state.videos.at(-1)!.key);
      },
    };
  }

  it('asks for video that is only received, with all candidates', async () => {
    const { api, get, player, wait } = create();
    FakeConnection.isGathering = true;
    player.start();
    await wait();
    const [connection] = FakeConnection.all;
    expect(connection.configuration).toEqual({
      iceServers: [{ urls: ['stun:x'] }],
    });
    expect(connection.transceivers).toEqual([
      ['video', 'recvonly'],
      ['audio', 'recvonly'],
    ]);
    expect(api.startLive).not.toHaveBeenCalled();
    connection.finishGathering();
    await wait();
    expect(api.startLive).toHaveBeenCalledWith('door', { offer: 'offer' });
    expect(connection.remoteDescription).toEqual({
      type: 'answer',
      sdp: 'answer',
    });
    expect(get().status).toBe('starting');
    player.handlePlaying(1);
    expect(get()).toMatchObject({ status: 'playing', isAsking: false });
    player.stop();
  });

  it('starts the next one before the end, and swaps when it plays', async () => {
    const { api, ended, get, keys, play, player, wait } = create();
    player.start();
    await play();
    await wait(51_000);
    expect(api.startLive).toHaveBeenCalledTimes(1);
    await wait(1_000);
    expect(api.startLive).toHaveBeenLastCalledWith('door', {
      offer: 'offer',
      follows: 's1',
    });
    // The first is still shown.
    expect(keys()).toEqual([1, 2]);
    expect(get().status).toBe('playing');
    expect(ended()).toEqual([]);
    await play();
    expect(keys()).toEqual([2]);
    expect(ended()).toEqual(['s1']);
    expect(FakeConnection.all[0].connectionState).toBe('closed');
    player.stop();
    expect(ended()).toEqual(['s1', 's2']);
  });

  it('tries again after the end if the next one is refused before', async () => {
    const { api, get, keys, play, player, wait } = create();
    player.start();
    await play();
    api.startLive.mockRejectedValueOnce(new Error('busy'));
    await wait(52_000);
    expect(keys()).toEqual([1]);
    expect(get().status).toBe('playing');
    await wait(8_400);
    expect(api.startLive).toHaveBeenCalledTimes(2);
    await wait(100);
    expect(api.startLive).toHaveBeenCalledTimes(3);
    await play();
    expect(get().status).toBe('playing');
    player.stop();
  });

  it('gives up if that does not work either', async () => {
    const { api, get, play, player, wait } = create();
    player.start();
    await play();
    api.startLive.mockRejectedValue(new Error('offline'));
    await wait(61_000);
    expect(get()).toMatchObject({
      status: 'failed',
      videos: [],
      error: { message: 'offline' },
    });
    await wait(WATCH_MS);
    expect(api.startLive).toHaveBeenCalledTimes(3);
    expect(get().status).toBe('failed');
  });

  it('connects again after losing the connection, as the same watching', async () => {
    const { api, ended, get, play, player, wait } = create();
    player.start();
    await play();
    FakeConnection.all[0].change('failed');
    await wait();
    expect(get().status).toBe('starting');
    expect(ended()).toEqual(['s1']);
    await wait();
    expect(api.startLive).toHaveBeenLastCalledWith('door', {
      offer: 'offer',
      follows: 's1',
    });
    FakeConnection.all[1].change('failed');
    await wait();
    expect(get().error).toBeInstanceOf(LiveConnectionError);
  });

  it('says so if no video comes, and how far it came', async () => {
    const { api, ended, get, player, wait } = create();
    const candidate = (type: string) =>
      `a=candidate:1 1 udp 1 192.0.2.1 9 typ ${type}\r\n`;
    api.startLive.mockResolvedValueOnce({
      id: 's1',
      answer: `v=0\r\n${candidate('host')}${candidate('host')}${candidate(
        'relay',
      )}`,
      durationMs: 60_000,
    });
    player.start();
    await wait(24_900);
    expect(get().status).toBe('starting');
    await wait(100);
    expect(get()).toMatchObject({ status: 'failed' });
    expect(get().error).toBeInstanceOf(LiveConnectionError);
    expect(get().error?.message).toBe(
      'connection new; ICE checking; candidates of the browser: none; of the camera: 2 host, 1 relay; video: 3 packets, 0 images',
    );
    expect(ended()).toEqual(['s1']);
  });

  it('asks, and stops after some minutes', async () => {
    const { api, get, play, player, wait } = create(10 * WATCH_MS);
    player.start();
    await play();
    await wait(WATCH_MS - ASK_BEFORE_MS);
    expect(get().isAsking).toBe(true);
    player.watchOn();
    expect(get().isAsking).toBe(false);
    await wait(WATCH_MS - 1);
    expect(get()).toMatchObject({ status: 'playing', isAsking: true });
    await wait(1);
    expect(get()).toMatchObject({
      status: 'stopped',
      reason: 'limit',
      isAsking: false,
      videos: [],
    });
    // Again is another start.
    player.start();
    await wait();
    expect(api.startLive).toHaveBeenLastCalledWith('door', { offer: 'offer' });
    player.stop();
  });

  it('ends what is only started when it was stopped already', async () => {
    const { api, ended, get, player, wait } = create();
    let answer!: (value: any) => void;
    api.startLive.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    player.start();
    await wait();
    player.stop('hidden');
    answer({ id: 'late', answer: 'answer', durationMs: 1 });
    await wait();
    expect(ended()).toEqual(['late']);
    expect(get()).toMatchObject({ status: 'stopped', reason: 'hidden' });
    expect(jest.getTimerCount()).toBe(0);
  });
});

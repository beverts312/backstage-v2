import { mockServices } from '@backstage/backend-test-utils';
import { DeviceState } from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
} from '@beverts312/backstage-plugin-smart-home-node';
import { createFakeProvider } from './__testUtils__/startSmartHome';
import { ProviderConnection } from './ProviderConnection';

describe('ProviderConnection', () => {
  const connect = (more: Partial<DeviceProvider>) => {
    const logger = mockServices.logger.mock();
    const connection = new ProviderConnection(
      createFakeProvider('acme', {}, more).provider,
      {
        logger,
        signals: { sendDevices: jest.fn(), sendState: jest.fn() },
        staleAfterMs: 60_000,
        timeouts: { readMs: 20, changeMs: 20 },
      },
    );
    return Object.assign(connection, { logger });
  };
  const never = () => new Promise<never>(() => {});

  it('does not wait forever', async () => {
    const connection = connect({
      getStates: never,
      getStatus: never,
      listDevices: never,
      setState: never,
    });
    const message = 'Fake acme is not available';
    await expect(connection.listDevices()).rejects.toThrow(message);
    await expect(connection.getStates(['a'])).rejects.toThrow(message);
    await expect(
      connection.setState('a', { switch: { on: true } }),
    ).rejects.toThrow(message);
    expect((await connection.getInfo()).status).toBe('unavailable');
  });

  it('says why some devices have no state, if users may know', async () => {
    const connection = connect({
      getStates: async () =>
        new Map<string, DeviceState | Error>([
          ['a', { reachable: true }],
          ['b', new DeviceError('Wait a minute', { status: 429 })],
          ['c', new Error('no route to 10.0.0.7')],
          ['d', new Error('no route to 10.0.0.7')],
        ]),
    });
    const states = await connection.getStates(['a', 'b', 'c', 'd']);
    expect(states.get('a')).toEqual({ reachable: true });
    expect((states.get('b') as Error).message).toBe('Wait a minute');
    for (const id of ['c', 'd']) {
      expect((states.get(id) as Error).message).toBe(
        'Fake acme is not available',
      );
    }
    expect(connection.logger.warn).toHaveBeenCalledTimes(1);
  });

  describe('snapshots', () => {
    const image = { data: Buffer.from('jpg'), contentType: 'image/jpeg' };
    const withSnapshot = (getSnapshot: (deviceId: string) => Promise<any>) =>
      connect({ camera: { getSnapshot } });
    afterEach(() => jest.useRealTimers());

    it('gives everyone who asks within a few seconds the same', async () => {
      jest.useFakeTimers();
      const getSnapshot = jest.fn(async () => ({ ...image }));
      const connection = withSnapshot(getSnapshot);
      const [first, second] = await Promise.all([
        connection.getSnapshot('a'),
        connection.getSnapshot('a'),
      ]);
      expect(second).toBe(first);
      await jest.advanceTimersByTimeAsync(4_000);
      expect(await connection.getSnapshot('a')).toBe(first);
      expect(getSnapshot).toHaveBeenCalledTimes(1);

      await connection.getSnapshot('b');
      expect(getSnapshot.mock.calls).toEqual([['a'], ['b']]);
      // Asking again doesn't keep it for longer.
      await jest.advanceTimersByTimeAsync(1_000);
      expect(await connection.getSnapshot('a')).not.toBe(first);
      expect(getSnapshot).toHaveBeenCalledTimes(3);
    });

    it('does not keep an error', async () => {
      const getSnapshot = jest.fn(async () => image);
      getSnapshot.mockRejectedValueOnce(new Error('no route to 10.0.0.7'));
      const connection = withSnapshot(getSnapshot);
      const results = await Promise.allSettled([
        connection.getSnapshot('a'),
        connection.getSnapshot('a'),
      ]);
      expect(results.map(({ status }) => status)).toEqual([
        'rejected',
        'rejected',
      ]);
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(await connection.getSnapshot('a')).toBe(image);
    });

    it('does not wait forever', async () => {
      await expect(withSnapshot(never).getSnapshot('a')).rejects.toThrow(
        'Fake acme is not available',
      );
    });

    it.each([
      ['is too large', { ...image, data: Buffer.alloc(20 * 1024 * 1024 + 1) }],
      ['is no image', { ...image, contentType: 'text/html' }],
    ])('does not pass on what %s', async (_, snapshot) => {
      const connection = withSnapshot(async () => snapshot);
      await expect(connection.getSnapshot('a')).rejects.toMatchObject({
        name: 'ServiceUnavailableError',
        message: 'Fake acme is not available',
      });
    });
  });

  it('ends live video that starts when no one waits for it', async () => {
    let answer!: (value: any) => void;
    const end = jest.fn(async () => {
      throw new Error('it is over');
    });
    const connection = connect({
      camera: {
        getSnapshot: async () => undefined,
        live: {
          start: () =>
            new Promise(resolve => {
              answer = resolve;
            }),
          end,
        },
      },
    });
    await expect(connection.startLive('a', 'offer')).rejects.toThrow();
    answer({ answer: 'sdp', session: 's', durationMs: 1 });
    await new Promise(resolve => {
      setTimeout(resolve, 5);
    });
    expect(end).toHaveBeenCalledWith('s');
  });

  it('works without updates if subscribing fails', () => {
    const connection = connect({
      subscribe: () => {
        throw new Error('no socket');
      },
    });
    expect(() => connection.start()).not.toThrow();
    expect(() => connection.stop()).not.toThrow();
  });
});

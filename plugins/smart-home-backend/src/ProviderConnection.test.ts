import { mockServices } from '@backstage/backend-test-utils';
import { DeviceProvider } from '@beverts312/backstage-plugin-smart-home-node';
import { createFakeProvider } from './__testUtils__/startSmartHome';
import { ProviderConnection } from './ProviderConnection';

describe('ProviderConnection', () => {
  const connect = (more: Partial<DeviceProvider>) => {
    const logger = mockServices.logger.mock();
    return new ProviderConnection(
      createFakeProvider('acme', {}, more).provider,
      {
        logger,
        signals: { sendDevices: jest.fn(), sendState: jest.fn() },
        timeouts: { readMs: 20, changeMs: 20 },
      },
    );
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

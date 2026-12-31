import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ServiceUnavailableError } from '@backstage/errors';
import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';
import { createDeviceEntity, toDeviceEntityName } from './createDeviceEntity';
import {
  createDeviceEntityProvider,
  DeviceEntityProviderOptions,
} from './createDeviceEntityProvider';

const DEVICE: DeviceDescription = {
  deviceId: 'a',
  name: 'Desk',
  type: 'light',
  capabilities: { light: { brightness: true, color: false } },
};
const settle = (ms = 5) =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });
const rateLimit = Object.assign(new Error('wait'), {
  name: 'AcmeRateLimitError',
});

describe('createDeviceEntityProvider', () => {
  async function start(options: Partial<DeviceEntityProviderOptions> = {}) {
    const listDevices = jest.fn(async () => [DEVICE]);
    const unsubscribe = jest.fn();
    let change!: () => void;
    let run!: () => Promise<void>;
    const provider = createDeviceEntityProvider({
      name: 'acme',
      listEntities: async () =>
        (await listDevices()).map(device =>
          createDeviceEntity({
            entityName: toDeviceEntityName('acme', device.deviceId),
            provider: 'acme',
            vendor: 'Acme',
            device,
            owner: 'group:default/home',
            location: 'acme:account',
          }),
        ),
      subscribe: onChange => {
        change = onChange;
        return unsubscribe;
      },
      expectedErrors: ['AcmeRateLimitError'],
      logger: mockServices.logger.mock(),
      taskRunner: {
        run: async ({ id, fn }) => {
          expect(id).toBe('acme:sync');
          run = fn as () => Promise<void>;
        },
      },
      ...options,
    });
    const applyMutation = jest.fn(async (_mutation: any) => {});
    await provider.connect({ applyMutation, refresh: async () => {} });
    await settle();
    const entities = (): Entity[] =>
      applyMutation.mock.lastCall![0].entities.map((item: any) => item.entity);
    return {
      applyMutation,
      change: () => change(),
      entities,
      listDevices,
      provider,
      run: () => run(),
      unsubscribe,
    };
  }

  it('provides all entities at startup, under its name', async () => {
    const { applyMutation, entities, provider } = await start();
    expect(provider.getProviderName()).toBe('acme');
    expect(applyMutation).toHaveBeenCalledTimes(1);
    expect(applyMutation).toHaveBeenCalledWith({
      type: 'full',
      entities: [{ entity: entities()[0], locationKey: 'acme' }],
    });
    expect(entities()[0].metadata.title).toBe('Desk');
  });

  it('writes nothing until it hears of a change', async () => {
    const { applyMutation, listDevices } = await start();
    await settle(20);
    expect(listDevices).toHaveBeenCalledTimes(1);
    expect(applyMutation).toHaveBeenCalledTimes(1);
  });

  it('changes the title of a renamed device, and never its ref', async () => {
    const { entities, listDevices, run } = await start();
    const [before] = entities();
    listDevices.mockResolvedValueOnce([{ ...DEVICE, name: 'Shelf' }]);
    await run();
    expect(entities()).toEqual([
      { ...before, metadata: { ...before.metadata, title: 'Shelf' } },
    ]);
  });

  it('asks once for many changes', async () => {
    const { applyMutation, change, listDevices } = await start();
    for (let i = 0; i < 5; i++) {
      change();
    }
    await settle();
    expect(listDevices).toHaveBeenCalledTimes(2);
    expect(applyMutation).toHaveBeenCalledTimes(2);
  });

  it('asks again if something changed while it asked', async () => {
    const { change, entities, listDevices } = await start();
    let answer!: (devices: DeviceDescription[]) => void;
    listDevices.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    change();
    await settle();
    listDevices.mockResolvedValueOnce([{ ...DEVICE, name: 'Newest' }]);
    change();
    answer([DEVICE]);
    await settle();
    expect(listDevices).toHaveBeenCalledTimes(3);
    expect(entities()[0].metadata.title).toBe('Newest');
  });

  it('waits until there are no more changes', async () => {
    const { change, listDevices, provider } = await start({ settleMs: 30 });
    expect(listDevices).not.toHaveBeenCalled();
    change();
    await settle(60);
    expect(listDevices).toHaveBeenCalledTimes(1);
    provider.stop();
  });

  it.each([
    ['the vendor is offline', new ServiceUnavailableError('down')],
    ['there were too many requests', rateLimit],
  ])('keeps the entities while %s', async (_, error) => {
    const { applyMutation, listDevices, run } = await start();
    listDevices.mockRejectedValueOnce(error);
    await run();
    expect(applyMutation).toHaveBeenCalledTimes(1);
    await run();
    expect(applyMutation).toHaveBeenCalledTimes(2);
  });

  it('keeps the entities if the list is empty or incomplete', async () => {
    const { applyMutation, listDevices, run } = await start();
    listDevices.mockResolvedValueOnce([]);
    await run();
    expect(applyMutation).toHaveBeenCalledTimes(1);

    const incomplete = await start({ isComplete: all => all.length > 1 });
    expect(incomplete.applyMutation).not.toHaveBeenCalled();
  });

  it('fails the task for other errors, and tries again', async () => {
    const { applyMutation, listDevices, run } = await start();
    listDevices.mockRejectedValueOnce(new Error('bug'));
    await expect(run()).rejects.toThrow('bug');
    applyMutation.mockRejectedValueOnce(new Error('database'));
    await expect(run()).rejects.toThrow('database');
    await run();
    expect(applyMutation).toHaveBeenCalledTimes(3);
  });

  it('does nothing after it was stopped', async () => {
    const { change, listDevices, provider, unsubscribe } = await start();
    provider.stop();
    change();
    await settle();
    expect(unsubscribe).toHaveBeenCalled();
    expect(listDevices).toHaveBeenCalledTimes(1);
  });
});

import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { kasaServiceRef } from './serviceRef';
import { FakeKasaDevice } from './testUtils/FakeKasaDevice';
import { sysinfo } from './testUtils/sysinfo';
import { KasaService } from './types';

async function startWith(kasa?: object) {
  let service: KasaService | undefined;
  const plugin = createBackendPlugin({
    pluginId: 'test',
    register(env) {
      env.registerInit({
        deps: { kasa: kasaServiceRef, logger: coreServices.logger },
        async init(deps) {
          service = deps.kasa;
        },
      });
    },
  });
  const backend = await startTestBackend({
    features: [
      plugin,
      mockServices.rootConfig.factory({ data: kasa ? { kasa } : {} }),
    ],
  });
  return { service: service!, stop: () => backend.stop() };
}

describe('kasaServiceRef', () => {
  it('uses the devices in config', async () => {
    const plug = await FakeKasaDevice.start(sysinfo('31'));
    const { service, stop } = await startWith({
      hosts: [`127.0.0.1:${plug.address.port}`],
    });
    const listener = jest.fn();
    const unsubscribe = service.subscribe(listener);
    const [{ deviceId }] = await service.listDevices();
    await service.setState(deviceId, { on: true });
    expect(listener).toHaveBeenCalledWith({
      type: 'state',
      deviceIds: [deviceId],
    });
    listener.mockClear();
    unsubscribe();
    await service.setState(deviceId, { on: false });
    expect(listener).not.toHaveBeenCalled();
    await stop();
    await plug.close();
  });

  it('starts and does nothing without config', async () => {
    const { service, stop } = await startWith();
    expect(await service.listDevices()).toEqual([]);
    await stop();
  });

  it('stops the start for a protection that is not valid', async () => {
    await expect(startWith({ protected: ['freezer'] })).rejects.toThrow(
      /kasa.protected\[0\]/,
    );
  });
});

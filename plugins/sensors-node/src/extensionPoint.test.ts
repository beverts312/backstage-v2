import {
  createBackendModule,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { startTestBackend } from '@backstage/backend-test-utils';
import { sensorsExtensionPoint } from './extensionPoint';
import { SensorProvider } from './types';

describe('sensorsExtensionPoint', () => {
  it('lets a module add a provider to the plugin', async () => {
    const providers: SensorProvider[] = [];
    const acme: SensorProvider = {
      id: 'acme',
      pollInterval: { minutes: 1 },
      getStates: async () => new Map(),
    };
    const backend = await startTestBackend({
      features: [
        createBackendPlugin({
          pluginId: 'sensors',
          register(reg) {
            reg.registerExtensionPoint(sensorsExtensionPoint, {
              addProvider: provider => providers.push(provider),
            });
            reg.registerInit({ deps: {}, init: async () => {} });
          },
        }),
        createBackendModule({
          pluginId: 'sensors',
          moduleId: 'acme',
          register(reg) {
            reg.registerInit({
              deps: { sensors: sensorsExtensionPoint },
              init: async ({ sensors }) => sensors.addProvider(acme),
            });
          },
        }),
      ],
    });
    expect(providers).toEqual([acme]);
    await backend.stop();
  });
});

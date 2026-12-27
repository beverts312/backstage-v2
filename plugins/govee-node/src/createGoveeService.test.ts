import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { createGoveeService } from './createGoveeService';
import { goveeServiceRef } from './serviceRef';
import { FAKE_GOVEE, FakeGovee } from './testUtils';
import { GoveeService } from './types';

describe('createGoveeService', () => {
  it('does nothing without config', async () => {
    const govee = createGoveeService({
      config: mockServices.rootConfig(),
      logger: mockServices.logger.mock(),
    });
    expect(govee.isConfigured()).toBe(false);
    expect(await govee.listLights()).toEqual([]);
    await expect(govee.getState(FAKE_GOVEE.colorLight)).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    govee.stop();
  });

  it('is a service that tells every listener about changes', async () => {
    const fake = await new FakeGovee().listen();
    let govee!: GoveeService;
    const backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: { govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: fake.url } },
        }),
        createBackendPlugin({
          pluginId: 'test',
          register(env) {
            env.registerInit({
              deps: { service: goveeServiceRef, logger: coreServices.logger },
              async init({ service }) {
                govee = service;
              },
            });
          },
        }),
      ],
    });
    try {
      expect(govee.isConfigured()).toBe(true);
      const listener = jest.fn();
      const stopped = jest.fn();
      govee.subscribe(() => {
        throw new Error('broken');
      });
      govee.subscribe(listener);
      govee.subscribe(stopped)();
      await govee.setState(FAKE_GOVEE.colorLight, { on: false });
      expect(listener).toHaveBeenCalledWith({
        type: 'state',
        deviceIds: [FAKE_GOVEE.colorLight],
      });
      expect(stopped).not.toHaveBeenCalled();
    } finally {
      await backend.stop();
      await fake.close();
    }
    await expect(govee.listLights()).rejects.toThrow(/has stopped/);
  });
});

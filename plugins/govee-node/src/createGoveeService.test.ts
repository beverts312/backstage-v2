import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { API_KEY, COLOR, StubGovee } from './__testUtils__/StubGovee';
import { createGoveeService } from './createGoveeService';
import { goveeServiceRef } from './serviceRef';
import { GoveeService } from './types';

describe('createGoveeService', () => {
  it('does nothing without config', async () => {
    const govee = createGoveeService({
      config: mockServices.rootConfig(),
      logger: mockServices.logger.mock(),
    });
    expect(govee.isConfigured()).toBe(false);
    expect(await govee.listLights()).toEqual([]);
    await expect(govee.getState(COLOR)).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    govee.stop();
  });

  it('is a service that tells every listener about changes', async () => {
    const stub = new StubGovee();
    const apiUrl = await stub.listen();
    let govee!: GoveeService;
    const backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: { govee: { apiKey: API_KEY, apiUrl } },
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
      await govee.setState(COLOR, { on: false });
      expect(listener).toHaveBeenCalledWith({
        type: 'state',
        deviceIds: [COLOR],
      });
      expect(stopped).not.toHaveBeenCalled();
    } finally {
      await backend.stop();
      await stub.close();
    }
    await expect(govee.listLights()).rejects.toThrow(/has stopped/);
  });
});

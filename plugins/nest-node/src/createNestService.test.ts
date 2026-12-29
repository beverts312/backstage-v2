import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import {
  DEVICE_ID,
  PROJECT,
  SECRETS,
  StubGoogle,
} from './__testUtils__/StubGoogle';
import { createNestService } from './createNestService';
import { nestServiceRef } from './serviceRef';
import { NestService } from './types';

describe('createNestService', () => {
  it('does nothing without config', async () => {
    const logger = mockServices.logger.mock();
    const nest = createNestService({
      config: mockServices.rootConfig({
        data: { nest: { admins: ['group:default/admins'] } },
      }),
      logger,
    });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(nest.isConfigured()).toBe(false);
    expect(await nest.listDevices()).toEqual([]);
    expect(await nest.getKnownStates()).toEqual([]);
    await expect(nest.getState(DEVICE_ID)).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    nest.stop();
  });

  it('warns about events without an account', () => {
    const logger = mockServices.logger.mock();
    const nest = createNestService({
      config: mockServices.rootConfig({
        data: {
          nest: { events: { subscription: 'projects/a/subscriptions/b' } },
        },
      }),
      logger,
    });
    expect(nest.isConfigured()).toBe(false);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/^Nest is off: .*refreshToken/),
    );
  });

  it('is a service that tells every listener about changes', async () => {
    const google = new StubGoogle();
    const apiUrl = await google.start();
    let nest!: NestService;
    const backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            nest: {
              projectId: PROJECT,
              clientId: 'client',
              clientSecret: SECRETS.clientSecret,
              refreshToken: SECRETS.refreshToken,
              apiUrl,
            },
          },
        }),
        createBackendPlugin({
          pluginId: 'test',
          register(env) {
            env.registerInit({
              deps: { service: nestServiceRef, logger: coreServices.logger },
              async init({ service }) {
                nest = service;
              },
            });
          },
        }),
      ],
    });
    try {
      expect(nest.isConfigured()).toBe(true);
      const listener = jest.fn();
      const stopped = jest.fn();
      nest.subscribe(() => {
        throw new Error('broken');
      });
      nest.subscribe(listener);
      nest.subscribe(stopped)();
      await nest.setState(DEVICE_ID, { heatCelsius: 20 });
      expect(listener).toHaveBeenCalledWith({
        type: 'state',
        deviceIds: [DEVICE_ID],
      });
      expect(stopped).not.toHaveBeenCalled();
    } finally {
      await backend.stop();
      await google.stop();
    }
    await expect(nest.listDevices()).rejects.toThrow(/has stopped/);
  });
});

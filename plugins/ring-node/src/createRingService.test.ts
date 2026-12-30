import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { MemoryLinkStore } from './testUtils/MemoryLinkStore';
import { createRingService } from './createRingService';
import { ringServiceRef } from './serviceRef';
import { RingService } from './types';

const ring = {
  clientId: 'client',
  clientSecret: 'secret',
  hmacKey: 'hmac',
  tokenKey: 'k'.repeat(32),
};

describe('createRingService', () => {
  it('does nothing without config', async () => {
    const service = createRingService({
      config: mockServices.rootConfig({ data: {} }),
      logger: mockServices.logger.mock(),
    });
    expect(service.isConfigured()).toBe(false);
    expect(await service.getLinkStatus()).toBe('off');
    await expect(service.listDevices()).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    service.stop();
  });

  it('is a service that tells every listener what happens', async () => {
    let service!: RingService;
    const backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({ data: { ring } }),
        createBackendPlugin({
          pluginId: 'test',
          register(env) {
            env.registerInit({
              deps: { ref: ringServiceRef, logger: coreServices.logger },
              async init({ ref }) {
                service = ref;
              },
            });
          },
        }),
      ],
    });
    try {
      expect(service.isConfigured()).toBe(true);
      expect(await service.getLinkStatus()).toBe('not-linked');
      await expect(service.listDevices()).rejects.toThrow(/ring-backend/);
      const early = jest.fn();
      service.subscribe(early);
      service.useLinkStore(new MemoryLinkStore());
      expect(early).toHaveBeenCalledWith({ type: 'link' });
      await expect(service.listDevices()).rejects.toMatchObject({
        name: 'RingLinkError',
        reason: 'not-linked',
      });

      const listener = jest.fn();
      const stopped = jest.fn();
      service.subscribe(() => {
        throw new Error('broken');
      });
      service.subscribe(listener);
      service.subscribe(stopped)();
      service.publish({ type: 'devices' });
      expect(listener).toHaveBeenCalledWith({ type: 'devices' });
      expect(stopped).not.toHaveBeenCalled();
    } finally {
      await backend.stop();
    }
  });
});

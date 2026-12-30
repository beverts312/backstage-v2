import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogModuleRing } from './module';

async function providerNames(ring?: object) {
  const addEntityProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [
      [catalogProcessingExtensionPoint, { addEntityProvider } as any],
    ],
    features: [
      catalogModuleRing,
      mockServices.rootConfig.factory({ data: ring ? { ring } : {} }),
    ],
  });
  return addEntityProvider.mock.calls.map(([p]) => p.getProviderName());
}

describe('catalogModuleRing', () => {
  it('does nothing without an app in the config', async () => {
    await expect(providerNames()).resolves.toEqual([]);
  });

  it('adds a provider for the app', async () => {
    await expect(
      providerNames({
        clientId: 'a',
        clientSecret: 'b',
        hmacKey: 'c',
        tokenKey: 'd'.repeat(32),
      }),
    ).resolves.toEqual(['ring']);
  });
});

import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogModuleGovee } from './module';

async function providerNames(govee?: object) {
  const addEntityProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [
      [catalogProcessingExtensionPoint, { addEntityProvider } as any],
    ],
    features: [
      catalogModuleGovee,
      mockServices.rootConfig.factory({ data: govee ? { govee } : {} }),
    ],
  });
  return addEntityProvider.mock.calls.map(([p]) => p.getProviderName());
}

describe('catalogModuleGovee', () => {
  it('does nothing without an account', async () => {
    await expect(providerNames()).resolves.toEqual([]);
  });

  it('adds a provider for the account', async () => {
    await expect(providerNames({ apiKey: 'x' })).resolves.toEqual(['govee']);
  });
});

import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogModuleNest } from './module';

async function providerNames(nest?: object) {
  const addEntityProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [
      [catalogProcessingExtensionPoint, { addEntityProvider } as any],
    ],
    features: [
      catalogModuleNest,
      mockServices.rootConfig.factory({ data: nest ? { nest } : {} }),
    ],
  });
  return addEntityProvider.mock.calls.map(([p]) => p.getProviderName());
}

describe('catalogModuleNest', () => {
  it('does nothing without an account', async () => {
    await expect(providerNames()).resolves.toEqual([]);
  });

  it('adds a provider for the account', async () => {
    await expect(
      providerNames({
        projectId: 'a',
        clientId: 'b',
        clientSecret: 'c',
        refreshToken: 'd',
      }),
    ).resolves.toEqual(['nest']);
  });
});

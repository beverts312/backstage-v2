import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogModuleHue } from './module';

async function providerNames(hue?: object) {
  const addEntityProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [
      [catalogProcessingExtensionPoint, { addEntityProvider } as any],
    ],
    features: [
      catalogModuleHue,
      mockServices.rootConfig.factory({ data: hue ? { hue } : {} }),
    ],
  });
  return addEntityProvider.mock.calls.map(([p]) => p.getProviderName());
}

describe('catalogModuleHue', () => {
  it('does nothing without bridges', async () => {
    await expect(providerNames()).resolves.toEqual([]);
  });

  it('adds a provider for each bridge', async () => {
    const bridge = (name: string) => ({
      name,
      host: 'http://localhost:1',
      bridgeId: 'ecb5fafffe000001',
      applicationKey: 'x',
    });
    await expect(
      providerNames({ bridges: [bridge('home'), bridge('cabin')] }),
    ).resolves.toEqual(['hue:home', 'hue:cabin']);
  });
});

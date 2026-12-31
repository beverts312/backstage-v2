import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { smartHomeModuleGovee } from './module';

async function providerIds(govee?: object) {
  const addProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [[smartHomeExtensionPoint, { addProvider }]],
    features: [
      smartHomeModuleGovee,
      mockServices.rootConfig.factory({ data: govee ? { govee } : {} }),
    ],
  });
  return addProvider.mock.calls.map(([{ id }]) => id);
}

describe('smartHomeModuleGovee', () => {
  it('adds a provider only with an account', async () => {
    await expect(providerIds()).resolves.toEqual([]);
    await expect(providerIds({ apiKey: 'x' })).resolves.toEqual(['govee']);
  });
});

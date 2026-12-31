import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { smartHomeModuleRing } from './module';

async function providerIds(ring?: object) {
  const addProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [[smartHomeExtensionPoint, { addProvider }]],
    features: [
      smartHomeModuleRing,
      mockServices.rootConfig.factory({ data: ring ? { ring } : {} }),
    ],
  });
  return addProvider.mock.calls.map(([{ id }]) => id);
}

describe('smartHomeModuleRing', () => {
  it('adds a provider only with an app', async () => {
    await expect(providerIds()).resolves.toEqual([]);
    await expect(
      providerIds({
        clientId: 'a',
        clientSecret: 'b',
        hmacKey: 'c',
        tokenKey: 'd'.repeat(32),
      }),
    ).resolves.toEqual(['ring']);
  });
});

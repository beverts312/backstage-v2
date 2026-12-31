import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { smartHomeModuleNest } from './module';

async function providerIds(nest?: object) {
  const addProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [[smartHomeExtensionPoint, { addProvider }]],
    features: [
      smartHomeModuleNest,
      mockServices.rootConfig.factory({ data: nest ? { nest } : {} }),
    ],
  });
  return addProvider.mock.calls.map(([{ id }]) => id);
}

describe('smartHomeModuleNest', () => {
  it('adds a provider only with an account', async () => {
    await expect(providerIds()).resolves.toEqual([]);
    await expect(
      providerIds({
        projectId: 'a',
        clientId: 'b',
        clientSecret: 'c',
        refreshToken: 'd',
      }),
    ).resolves.toEqual(['nest']);
  });
});

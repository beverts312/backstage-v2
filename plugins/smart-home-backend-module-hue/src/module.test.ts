import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { smartHomeModuleHue } from './module';

async function providerIds(hue?: object) {
  const addProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [[smartHomeExtensionPoint, { addProvider }]],
    features: [
      smartHomeModuleHue,
      mockServices.rootConfig.factory({ data: hue ? { hue } : {} }),
    ],
  });
  return addProvider.mock.calls.map(([{ id }]) => id);
}

describe('smartHomeModuleHue', () => {
  it('adds one provider for all bridges, and none without', async () => {
    const bridge = (name: string) => ({
      name,
      host: 'http://localhost:1',
      bridgeId: 'ecb5fafffe000001',
      applicationKey: 'x',
    });
    await expect(providerIds()).resolves.toEqual([]);
    await expect(
      providerIds({ bridges: [bridge('home'), bridge('cabin')] }),
    ).resolves.toEqual(['hue']);
  });
});

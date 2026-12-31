import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { FakeProtectConsole } from '@beverts312/backstage-plugin-protect-node/testUtils';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { smartHomeModuleProtect } from './module';

async function providerIds(config: object) {
  const addProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [[smartHomeExtensionPoint, { addProvider }]],
    features: [
      smartHomeModuleProtect,
      mockServices.rootConfig.factory({ data: config as any }),
    ],
  });
  return addProvider.mock.calls.map(([{ id }]) => id);
}

describe('smartHomeModuleProtect', () => {
  it('adds a provider only with a console for Protect', async () => {
    const server = await new FakeProtectConsole().listen();
    const consoles = [
      { name: 'home', host: server.url, apiKey: 'fake-api-key' },
    ];
    await expect(providerIds({ ubiquiti: { consoles } })).resolves.toEqual([]);
    await expect(providerIds({ protect: { consoles } })).resolves.toEqual([
      'protect',
    ]);
    await server.close();
  });
});

import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { FakeProtectConsole } from '@beverts312/backstage-plugin-protect-node/testUtils';
import { catalogModuleProtect } from './module';

async function providerNames(config: object) {
  const addEntityProvider = jest.fn();
  await startTestBackend({
    extensionPoints: [
      [catalogProcessingExtensionPoint, { addEntityProvider } as any],
    ],
    features: [
      catalogModuleProtect,
      mockServices.rootConfig.factory({ data: config as any }),
    ],
  });
  return addEntityProvider.mock.calls.map(([p]) => p.getProviderName());
}

describe('catalogModuleProtect', () => {
  it('does nothing for a console that is only for UniFi Network', async () => {
    const consoles = [{ name: 'home', host: '192.0.2.1', apiKey: 'key' }];
    await expect(providerNames({ ubiquiti: { consoles } })).resolves.toEqual(
      [],
    );
  });

  it('adds a provider for each console', async () => {
    const server = await new FakeProtectConsole().listen();
    const console = { host: server.url, apiKey: 'fake-api-key' };
    await expect(
      providerNames({
        protect: {
          consoles: [
            { name: 'home', ...console },
            { name: 'cabin', ...console },
          ],
        },
      }),
    ).resolves.toEqual(['protect:home', 'protect:cabin']);
    await server.close();
  });
});

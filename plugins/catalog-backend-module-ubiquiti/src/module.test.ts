import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { catalogModuleUbiquiti } from './module';

async function start(ubiquiti?: object) {
  const addEntityProvider = jest.fn();
  const addProcessor = jest.fn();
  await startTestBackend({
    extensionPoints: [
      [
        catalogProcessingExtensionPoint,
        { addEntityProvider, addProcessor } as any,
      ],
    ],
    features: [
      catalogModuleUbiquiti,
      catalogServiceMock.factory(),
      mockServices.rootConfig.factory({ data: ubiquiti ? { ubiquiti } : {} }),
    ],
  });
  return {
    providers: addEntityProvider.mock.calls.map(([p]) => p.getProviderName()),
    processors: addProcessor.mock.calls.map(([p]) => p.getProcessorName()),
  };
}

describe('catalogModuleUbiquiti', () => {
  it('provides nothing without consoles, but still reads annotations', async () => {
    await expect(start()).resolves.toEqual({
      providers: [],
      processors: ['UbiquitiProcessor'],
    });
  });

  it('adds a provider for each console', async () => {
    const consoles = ['home', 'cabin'].map(name => ({
      name,
      host: 'http://localhost:1',
      apiKey: 'x',
    }));
    await expect(start({ consoles })).resolves.toMatchObject({
      providers: ['ubiquiti:home', 'ubiquiti:cabin'],
    });
  });

  it('refuses a bad catalog repo at startup', async () => {
    await expect(start({ catalogRepo: { url: 'nope' } })).rejects.toThrow(
      /ubiquiti\.catalogRepo\.url/,
    );
  });
});

import {
  coreServices,
  createBackendModule,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import {
  catalogProcessingExtensionPoint,
  EntityProvider,
} from '@backstage/plugin-catalog-node';
import express from 'express';
import { catalogModuleBackstageApis } from './backstageApis';

const plugin = (pluginId: string, answer: express.RequestHandler) =>
  createBackendPlugin({
    pluginId,
    register(env) {
      env.registerInit({
        deps: { http: coreServices.httpRouter },
        async init({ http }) {
          http.use(express.Router().get('/openapi.json', answer));
        },
      });
    },
  });

/** Runs the provider once, with plugins that answer in these ways. */
async function run(answers: Record<string, express.RequestHandler>) {
  let provider: EntityProvider;
  const scheduler = mockServices.scheduler.mock();
  const backend = await startTestBackend({
    extensionPoints: [
      [
        catalogProcessingExtensionPoint,
        { addEntityProvider: (p: EntityProvider) => (provider = p) } as any,
      ],
    ],
    features: [
      catalogModuleBackstageApis as ReturnType<typeof createBackendModule>,
      ...Object.entries(answers).map(([id, answer]) => plugin(id, answer)),
      scheduler.factory,
      mockServices.rootConfig.factory({
        data: { backend: { baseUrl: 'http://backstage.example' } },
      }),
      mockServices.rootSystemMetadata.mock({
        getInstalledPlugins: async () =>
          Object.keys(answers).map(pluginId => ({ pluginId, modules: [] })),
      } as any).factory,
    ],
  });
  const applyMutation = jest.fn();
  try {
    await provider!.connect({ applyMutation, refresh: jest.fn() });
    await scheduler.scheduleTask.mock.calls[0][0].fn(
      new AbortController().signal,
    );
  } finally {
    await backend.stop();
  }
  return applyMutation.mock.calls[0][0].entities.map((e: any) => e.entity);
}

const spec = { openapi: '3.0.3', info: { description: 'Feeds' }, paths: {} };

describe('catalogModuleBackstageApis', () => {
  it('adds the plugins that have a spec', async () => {
    const entities = await run({
      rss: (_req, res) => res.json(spec),
      none: (_req, res) => res.status(404).json({}),
      page: (_req, res) => res.send('<html></html>'),
    });
    expect(entities).toHaveLength(1);
    expect(entities[0]).toMatchObject({
      kind: 'API',
      metadata: { name: 'rss-api', description: 'Feeds' },
      spec: { type: 'openapi' },
    });
    expect(JSON.parse(entities[0].spec.definition)).toEqual({
      ...spec,
      servers: [{ url: 'http://backstage.example' }],
    });
  });

  it('changes nothing if a plugin fails', async () => {
    await expect(
      run({
        rss: (_req, res) => res.json(spec),
        broken: (_req, res) => res.status(500).json({}),
      }),
    ).rejects.toThrow('Could not get the API of broken: 500');
  });
});

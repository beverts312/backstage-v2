import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogBackend from '@backstage/plugin-catalog-backend';
import catalogLogsModule from '@backstage/plugin-catalog-backend-module-logs';
import mediaModule from '@beverts312/backstage-plugin-catalog-backend-module-media';
import { readFileSync } from 'fs';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';

/** The `catalog` that the app really has. */
const { catalog } = parse(
  readFileSync(resolve(__dirname, '../../../app-config.yaml'), 'utf8'),
);
const mediaLocation = catalog.locations.find((l: { target: string }) =>
  l.target.includes('/media/'),
);

const asset = (name: string) => `
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata: { name: ${name} }
spec:
  type: image
  owner: studio
  files:
    - { role: original, store: nas, path: a.jpg, mimeType: image/jpeg }
`;
const component = (name: string) => `
apiVersion: backstage.io/v1alpha1
kind: Component
metadata: { name: ${name} }
spec: { type: service, lifecycle: production, owner: studio }
`;
const files: Record<string, string> = {
  '/media/listed.yaml': asset('listed'),
  '/registered-asset.yaml': asset('registered'),
  '/registered-component.yaml': component('registered'),
};

describe('catalog rules in app-config.yaml', () => {
  let fileServer: Server;
  let host: string;
  beforeAll(async () => {
    fileServer = createServer((req, res) => {
      const file = files[req.url ?? ''];
      res.writeHead(file ? 200 : 404).end(file);
    });
    await new Promise<void>(done => fileServer.listen(0, 'localhost', done));
    host = `localhost:${(fileServer.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise(done => fileServer.close(done)));

  // Whoever can add an asset can name any file in a store, and so play it.
  it('only allow media assets from the media folder', async () => {
    const logger = mockServices.logger.mock();
    const { server } = await startTestBackend({
      features: [
        catalogBackend,
        catalogLogsModule,
        logger.factory,
        mediaModule,
        mockServices.rootConfig.factory({
          data: {
            backend: { reading: { allow: [{ host }] } },
            catalog: {
              rules: catalog.rules,
              locations: [
                {
                  ...mediaLocation,
                  target: `http://${host}/media/listed.yaml`,
                },
              ],
            },
          },
        }),
      ],
    });
    // As the "Register existing component" page does.
    for (const name of ['asset', 'component']) {
      await request(server)
        .post('/api/catalog/locations')
        .send({
          type: 'url',
          target: `http://${host}/registered-${name}.yaml`,
        })
        .expect(201);
    }

    const list = async (): Promise<Entity[]> =>
      (await request(server).get('/api/catalog/entities')).body;
    const refs = (entities: Entity[]) =>
      entities
        .filter(({ kind }) => kind !== 'Location')
        .map(({ kind, metadata }) => `${kind} ${metadata.name}`)
        .sort();
    const refused = () =>
      logger.warn.mock.calls
        .map(([message]) => message)
        .filter(message => message.includes('is not of an allowed kind'));

    const deadline = Date.now() + 20_000;
    while (
      (refs(await list()).length < 2 || !refused().length) &&
      Date.now() < deadline
    ) {
      await new Promise(done => setTimeout(done, 100));
    }
    expect(refused()[0]).toContain('mediaasset:default/registered');
    expect(refs(await list())).toEqual([
      'Component registered',
      'MediaAsset listed',
    ]);
  }, 30_000);

  it('allow media assets and collections in one place, and nothing else there', () => {
    const allowing = [...catalog.rules, ...catalog.locations].filter(entry =>
      /MediaAsset|MediaCollection/.test(JSON.stringify(entry)),
    );
    expect(allowing).toEqual([mediaLocation]);
    expect(mediaLocation.rules).toEqual([
      { allow: ['MediaAsset', 'MediaCollection'] },
    ]);
  });

  // A template runs with the credentials of the backend.
  it('allow templates in the two template folders, and nothing else there', () => {
    const allowing = [...catalog.rules, ...catalog.locations].filter(entry =>
      JSON.stringify(entry).includes('Template'),
    );
    expect(allowing).toEqual(
      ['catalog', 'backstage-v2'].map(repo => ({
        type: 'url',
        target: `https://github.com/beverts312/${repo}/blob/main/templates/*/template.{yaml,yml}`,
        rules: [{ allow: ['Template'] }],
      })),
    );
  });
});

import {
  coreServices,
  createServiceFactory,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import catalogModuleGcs from '@beverts312/backstage-plugin-catalog-backend-module-gcs';
import { readFileSync } from 'fs';
import request from 'supertest';
import { parse } from 'yaml';
import { bucketFixturesServiceFactory } from './bucketFixtures';

const FILES = '/fixtures/gcs/example-catalog';

describe('bucket fixtures', () => {
  async function start() {
    const { gcs, catalog } = parse(
      readFileSync(
        resolvePackagePath('dev-backend', 'app-config.yaml'),
        'utf8',
      ),
    );
    const scheduler = mockServices.scheduler();
    const { server } = await startTestBackend({
      features: [
        catalogPlugin,
        catalogModuleGcs,
        bucketFixturesServiceFactory,
        createServiceFactory({
          service: coreServices.scheduler,
          deps: {},
          factory: () => scheduler,
        }),
        mockServices.rootConfig.factory({
          data: {
            backend: { baseUrl: 'http://localhost:7007' },
            gcs,
            catalog: { providers: catalog.providers },
          },
        }),
      ],
    });
    const app = request(server);
    /** Gives the names once they are as expected, or else after a while. */
    const namesWhen = async (expected: string[]) => {
      const deadline = Date.now() + 10_000;
      let names: string[] = [];
      do {
        const { body } = await app.get('/api/catalog/entities');
        names = body.map((e: any) => e.metadata.name).sort();
        await new Promise(done => setTimeout(done, 50));
      } while (`${names}` !== `${expected}` && Date.now() < deadline);
      return names;
    };
    const scan = (id: string) =>
      scheduler.triggerTask(`gcs-provider:${id}:sync`);
    return { app, namesWhen, scan };
  }

  it('adds the example files to the catalog, and follows changes', async () => {
    const { app, namesWhen, scan } = await start();
    // Neither the user, which isn't allowed, nor the broken file.
    const before = ['gift-cards', 'gift-cards-api', 'loyalty'];
    expect(await namesWhen(before)).toEqual(before);

    const { body } = await app.get(FILES).expect(200);
    expect(body.map((file: any) => file.key)).toEqual([
      'drafts/broken.yaml',
      'drafts/loyalty.yaml',
      'shop/gift-cards.yaml',
      'shop/not-allowed.yaml',
    ]);

    const { text } = await app.get(`${FILES}/drafts/loyalty.yaml`).expect(200);
    await app
      .put(`${FILES}/shop/new.yaml`)
      .type('form')
      .send(text.replace('name: loyalty', 'name: vouchers'))
      .expect(204);
    await app.delete(`${FILES}/shop/gift-cards.yaml`).expect(204);
    await scan('shop');
    const after = ['loyalty', 'vouchers'];
    expect(await namesWhen(after)).toEqual(after);
  }, 30_000);

  it('refuses what a bucket would', async () => {
    const { app } = await start();
    const statuses = [
      await app.get('/fixtures/gcs/other'),
      await app.get(`${FILES}/nothing.yaml`),
      await app.put(`${FILES}/a//b.yaml`).send('x'),
    ].map(({ status }) => status);
    expect(statuses).toEqual([404, 404, 400]);
  }, 30_000);
});

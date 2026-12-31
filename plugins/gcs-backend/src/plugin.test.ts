import {
  createServiceFactory,
  coreServices,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  createInMemoryGcsService,
  gcsServiceRef,
} from '@beverts312/backstage-plugin-gcs-node';
import request from 'supertest';
import { gcsPlugin } from './plugin';

const data = {
  gcs: {
    buckets: [
      { name: 'private-one', http: 'authenticated' },
      { name: 'public-one', http: 'public' },
      { name: 'internal-one' },
    ],
  },
};

async function start() {
  const gcs = createInMemoryGcsService({ config: new ConfigReader(data) });
  for (const name of ['private-one', 'public-one', 'internal-one']) {
    await gcs
      .bucket(name)
      .put('f.txt', Buffer.from(name), { contentType: 'text/plain' });
  }
  const { server } = await startTestBackend({
    features: [
      gcsPlugin,
      mockServices.rootConfig.factory({ data }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      createServiceFactory({
        service: gcsServiceRef,
        deps: { logger: coreServices.rootLogger },
        factory: () => gcs,
      }),
    ],
  });
  return request(server);
}

describe('gcsPlugin', () => {
  it('lets only signed-in callers read an authenticated bucket', async () => {
    const agent = await start();
    const url = '/api/gcs/buckets/private-one/objects/f.txt';
    expect((await agent.get(url)).status).toBe(401);
    const res = await agent
      .get(url)
      .set('Authorization', mockCredentials.user.header());
    expect(res.status).toBe(200);
    expect(res.text).toBe('private-one');
  });

  it('lets anyone read a public bucket', async () => {
    const agent = await start();
    const res = await agent.get('/api/gcs/buckets/public-one/objects/f.txt');
    expect(res.status).toBe(200);
    expect(res.text).toBe('public-one');
  });

  it('does not serve a bucket with http none', async () => {
    const agent = await start();
    const res = await agent
      .get('/api/gcs/buckets/internal-one/objects/f.txt')
      .set('Authorization', mockCredentials.user.header());
    expect(res.status).toBe(404);
  });

  it('has an OpenAPI spec for the catalog', async () => {
    const agent = await start();
    const res = await agent
      .get('/api/gcs/openapi.json')
      .set('Authorization', mockCredentials.service.header());
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.paths)).toEqual([
      '/api/gcs/buckets/{bucket}/objects/{key}',
    ]);
  });
});

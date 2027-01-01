import { createServiceFactory } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  createInMemoryGcsService,
  GcsBucket,
  gcsServiceRef,
} from '@beverts312/backstage-plugin-gcs-node';
import request from 'supertest';
import { parse } from 'yaml';
import { peoplePlugin } from './plugin';

const person = (name: string, more = '') => `# About ${name}.
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: people
  name: ${name}
spec:
  memberOf: []
${more}`;
const friendOf = (name: string) =>
  `  relationships:\n    - type: friend\n      target: ${name}\n`;
const URL = '/api/people/people';
const FIELDS = {
  displayName: 'Kim Sample',
  details: { phones: [], usernames: [] },
  profiles: [],
  companies: [],
  relationships: [],
};

describe('peoplePlugin with a bucket', () => {
  async function start(
    options: { files?: Record<string, string>; providers?: object } = {},
  ) {
    const data: any = {
      gcs: { buckets: [{ name: 'acme', prefix: 'catalog' }] },
      people: { catalogBucket: { name: 'acme' } },
      catalog: {
        providers: {
          gcs: options.providers ?? { x: { bucket: 'acme', allow: ['User'] } },
        },
      },
    };
    const gcs = createInMemoryGcsService({ config: new ConfigReader(data) });
    // One handle, so that tests can make its methods fail.
    const bucket: GcsBucket = gcs.bucket('acme');
    const put = (key: string, text: string) =>
      bucket.put(key, Buffer.from(text), { contentType: 'text/yaml' });
    const files = options.files ?? {
      'people/jane.yaml': person('jane'),
      'people/others.yml': [person('sam'), person('alex')].join('---\n'),
      'people/old/kim.yaml': person('kim'),
      'people/notes.txt': 'x',
      'users/eve.yaml': person('eve'),
    };
    for (const [key, text] of Object.entries(files)) {
      await put(key, text);
    }
    const publish = jest.fn(async (_: any) => {});
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const backend = await startTestBackend({
      features: [
        peoplePlugin,
        logger.factory,
        mockServices.rootConfig.factory({ data }),
        createServiceFactory({
          service: gcsServiceRef,
          deps: {},
          factory: () => ({
            bucket: () => bucket,
            listBuckets: () => ['acme'],
          }),
        }),
        createServiceFactory({
          service: eventsServiceRef,
          deps: {},
          factory: () => ({ publish, subscribe: async () => {} }),
        }),
        catalogServiceMock.mock().factory,
        mockServices.permissions.mock({
          authorize: async (requests: any[]) =>
            requests.map(() => ({ result: AuthorizeResult.ALLOW })) as any,
        }).factory,
      ],
    });
    const text = async (key: string) =>
      (await bucket.head(key)) && String(await bucket.download(key));
    const all = async () => {
      const { objects } = await bucket.list({ recursive: true });
      return Object.fromEntries(
        await Promise.all(
          objects.map(async ({ key }) => [key, await text(key)]),
        ),
      );
    };
    const app = request(backend.server);
    const get = async (name: string) => (await app.get(`${URL}/${name}`)).body;
    return { all, app, bucket, get, logger, publish, put, text };
  }

  it('gives a person as it is in the bucket', async () => {
    const { app, get, logger } = await start();
    expect(await get('jane')).toMatchObject({
      name: 'jane',
      url: 'https://storage.cloud.google.com/acme/catalog/people/jane.yaml',
    });
    expect((await get('alex')).url).toMatch(/others\.yml$/);
    for (const name of ['kim', 'eve']) {
      expect((await app.get(`${URL}/${name}`)).status).toBe(404);
    }
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('adds, changes and deletes a person, and tells the catalog', async () => {
    const { app, bucket, get, publish, text } = await start();
    const added = await app.post(URL).send({ name: 'kim', fields: FIELDS });
    expect(added.status).toBe(201);
    expect(added.body).toEqual({
      entityRef: 'user:people/kim',
      isChanged: true,
    });
    expect(parse((await text('people/kim.yaml'))!).metadata.name).toBe('kim');
    expect((await bucket.head('people/kim.yaml'))?.metadata).toEqual({
      'changed-by': 'user:default/mock',
    });
    expect(publish.mock.calls).toEqual([
      [
        {
          topic: 'gcs.objects.changed',
          eventPayload: {
            bucket: 'acme',
            objects: ['catalog/people/kim.yaml'],
          },
        },
      ],
    ]);

    const { version, fields } = await get('jane');
    const same = await app.put(`${URL}/jane`).send({ version, fields });
    expect(same.body).toEqual({
      entityRef: 'user:people/jane',
      isChanged: false,
    });
    expect(publish).toHaveBeenCalledTimes(1);
    fields.details.location = 'Springfield';
    await app.put(`${URL}/jane`).send({ version, fields });
    expect(await text('people/jane.yaml')).toBe(
      `${person('jane')}  details:\n    location: Springfield\n`,
    );

    const stale = await app.delete(`${URL}/jane`).query({ version });
    expect(stale.status).toBe(409);
    const now = (await get('jane')).version;
    const deleted = await app.delete(`${URL}/jane`).query({ version: now });
    expect(deleted.status).toBe(200);
    expect(await text('people/jane.yaml')).toBeUndefined();
  });

  it('refuses names that are taken', async () => {
    const { app, all } = await start();
    const before = await all();
    for (const name of ['jane', 'sam']) {
      const { status } = await app.post(URL).send({ name, fields: FIELDS });
      expect(status).toBe(409);
    }
    expect(await all()).toEqual(before);
  });

  it('lets only one of two changes at the same time win', async () => {
    const { app, get } = await start();
    const { version, fields } = await get('jane');
    const change = (location: string) =>
      app.put(`${URL}/jane`).send({
        version,
        fields: { ...fields, details: { ...fields.details, location } },
      });
    const changes = await Promise.all([change('A'), change('B')]);
    expect(changes.map(({ status }) => status).sort()).toEqual([200, 409]);

    const add = () => app.post(URL).send({ name: 'kim', fields: FIELDS });
    const adds = await Promise.all([add(), add()]);
    expect(adds.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  describe('merging', () => {
    const files = {
      'people/jane.yaml': person('jane'),
      'people/janie.yaml': person('janie'),
      'people/sam.yaml': person('sam', friendOf('janie')),
    };
    async function startMerge() {
      const backend = await start({ files });
      const [jane, janie] = [
        await backend.get('jane'),
        await backend.get('janie'),
      ];
      const merge = () =>
        backend.app.post(`${URL}/jane/merge`).send({
          version: jane.version,
          other: 'janie',
          otherVersion: janie.version,
          fields: { ...jane.fields, displayName: 'Jane' },
        });
      return { ...backend, merge };
    }

    it('changes everyone, and deletes the other one last', async () => {
      const { all, bucket, merge, publish } = await startMerge();
      const put = jest.spyOn(bucket, 'put');
      const remove = jest.spyOn(bucket, 'delete');
      expect((await merge()).status).toBe(200);
      const after = await all();
      expect(Object.keys(after)).toEqual([
        'people/jane.yaml',
        'people/sam.yaml',
      ]);
      expect(after['people/sam.yaml']).toContain('target: user:people/jane\n');
      expect(Math.max(...put.mock.invocationCallOrder)).toBeLessThan(
        remove.mock.invocationCallOrder[0],
      );
      expect(publish.mock.calls[0][0].eventPayload.objects.sort()).toEqual([
        'catalog/people/jane.yaml',
        'catalog/people/janie.yaml',
        'catalog/people/sam.yaml',
      ]);
    });

    it('undoes all of it if a part fails', async () => {
      const { all, bucket, logger, merge, publish } = await startMerge();
      jest.spyOn(bucket, 'delete').mockRejectedValue(new Error('no access'));
      const { status, body } = await merge();
      expect(status).toBe(503);
      expect(body.error.message).not.toContain('no access');
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('no access'),
      );
      expect(await all()).toEqual(files);
      expect(publish).not.toHaveBeenCalled();
    });

    it('tries again if someone else is changed meanwhile', async () => {
      const { all, bucket, merge } = await startMerge();
      const original = bucket.put.bind(bucket);
      let isFirst = true;
      jest.spyOn(bucket, 'put').mockImplementation(async (key, ...rest) => {
        if (isFirst && key === 'people/sam.yaml') {
          isFirst = false;
          await original(
            key,
            Buffer.from(`${files['people/sam.yaml']}# new\n`),
            { contentType: 'text/yaml' },
          );
        }
        return original(key, ...rest);
      });
      expect((await merge()).status).toBe(200);
      const after = await all();
      expect(after['people/sam.yaml']).toContain('# new');
      expect(after['people/sam.yaml']).toContain('target: user:people/jane\n');
      expect(after['people/janie.yaml']).toBeUndefined();
    });
  });

  it('says so if the bucket fails, and warns without a provider', async () => {
    const { app, bucket, logger } = await start({
      providers: { x: { bucket: 'acme' } },
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('allows User'),
    );
    jest.spyOn(bucket, 'list').mockRejectedValue(new Error('no access'));
    const { status, body } = await app.get(`${URL}/jane`);
    expect(status).toBe(503);
    expect(body.error.message).toBe(
      'Could not read the catalog bucket. Try again later.',
    );
  });
});

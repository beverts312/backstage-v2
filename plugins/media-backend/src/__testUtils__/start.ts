import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  createMediaStoresService,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { createInMemoryStorageService } from '@beverts312/backstage-plugin-storage-node';
import request from 'supertest';
import { parse } from 'yaml';
import mediaPlugin from '../index';

export const bucket = (name: string, spec: object = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    annotations: { 'backstage.io/managed-by-location': 'file:/buckets/a.yaml' },
  },
  spec: {
    type: 'bucket',
    owner: 'studio',
    vendor: 'google',
    externalId: `acme-${name}`,
    ...spec,
  } as Entity['spec'],
});
export const asset = (name: string, location = ''): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: {
    name,
    annotations: { 'backstage.io/managed-by-location': location },
  },
  spec: {},
});
const jane: Entity = {
  apiVersion: 'v1',
  kind: 'User',
  metadata: { name: 'jane' },
  spec: {},
};
export const LIBRARY = 'resource:default/library';
export const RAW = 'resource:default/raw';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});

/** The media backend with buckets in memory: library, raw and the public site. */
export async function start(
  options: {
    denied?: string;
    defaults?: object;
    entities?: Entity[];
    /** What is mounted at /media. */
    folder?: string;
  } = {},
) {
  const { denied, defaults = { entityBucket: 'library' } } = options;
  const data = {
    media: { buckets: { locations: ['/buckets/'] }, defaults },
    ...(options.folder && {
      storage: {
        mounts: {
          entity: 'component:default/app',
          paths: [{ path: '/media', folder: options.folder }],
        },
      },
    }),
  };
  const config = new ConfigReader(data);
  const catalog = catalogServiceMock({
    entities: [
      bucket('library'),
      bucket('raw'),
      bucket('site', { publicAccess: true }),
      jane,
      ...(options.entities ?? []),
    ],
  });
  const storage = createInMemoryStorageService({ config });
  const open = (name: string) =>
    storage.connect({ vendor: 'google', bucket: `acme-${name}` });
  const put = async (name: string, key: string, text = 'x') =>
    (await open(name)).put(key, Buffer.from(text), {
      contentType: 'text/plain',
    });
  const read = async (key: string) =>
    parse((await (await open('library')).download(key)).toString());
  await put('raw', 'day 1/Beach_at dawn.mov', '12345');
  await put('site', 'logo.png');
  const events = { publish: jest.fn(async () => {}), subscribe: jest.fn() };
  const audit: any[] = [];
  const backend = await startTestBackend({
    features: [
      mediaPlugin,
      mockServices.rootConfig.factory({ data }),
      mockServices.permissions.mock({
        authorize: async (requests: any[]) =>
          requests.map(({ permission }) => ({
            result:
              permission.name === denied
                ? AuthorizeResult.DENY
                : AuthorizeResult.ALLOW,
          })) as any,
      }).factory,
      mockServices.auditor.mock({
        createEvent: async (event: any) => ({
          success: async (more: any) => {
            audit.push({ id: event.eventId, ...event.meta, ...more?.meta });
          },
          fail: async ({ error }: any) => {
            audit.push({ id: event.eventId, ...event.meta, error: error.name });
          },
        }),
      }).factory,
      createServiceFactory({
        service: catalogServiceRef,
        deps: {},
        factory: () => catalog as any,
      }),
      createServiceFactory({
        service: eventsServiceRef,
        deps: {},
        factory: () => events,
      }),
      createServiceFactory({
        service: mediaStoresServiceRef,
        deps: {},
        factory: () =>
          createMediaStoresService({
            config,
            s3: createInMemoryS3Service({ config }),
            gcs: createInMemoryGcsService({ config }),
            catalog: { auth: mockServices.auth(), catalog, storage },
          }),
      }),
    ],
  });
  cleanup.push(() => backend.stop());
  const agent = request.agent(backend.server);
  agent.set('Authorization', mockCredentials.user.header());
  const info = (ref: string) =>
    agent.get('/api/media/imports').query({ bucket: ref });
  const send = (body: object = {}) =>
    agent.post('/api/media/imports').send({
      bucket: RAW,
      path: 'day 1/Beach_at dawn.mov',
      details: { title: 'Beach at dawn!', tags: ['drone'] },
      sharing: { owner: 'user:default/jane' },
      ...body,
    });
  return { agent, info, send, put, read, events, audit, open };
}

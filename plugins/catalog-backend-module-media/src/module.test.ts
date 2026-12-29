import { createServiceFactory } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  MediaStore,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { testEntities } from './__testUtils__/testEntities';
import { catalogModuleMedia } from './module';

const annotations = {
  'backstage.io/managed-by-location': 'test:x',
  'backstage.io/managed-by-origin-location': 'test:x',
};
const asset = (name: string, spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, annotations },
  spec: {
    type: 'image',
    owner: 'Studio',
    files: [
      {
        role: 'original',
        store: 'nas',
        path: `${name}.jpg`,
        mimeType: 'image/jpeg',
      },
    ],
    ...spec,
  },
});
const studio: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name: 'studio', annotations },
  spec: { type: 'team', children: [] },
};

describe('catalogModuleMedia', () => {
  it('adds media assets to a real catalog', async () => {
    const { server } = await startTestBackend({
      features: [
        catalogPlugin,
        mockServices.rootConfig.factory({ data: {} }),
        catalogModuleMedia,
        testEntities([
          studio,
          asset('broken', { access: { readers: [] } }),
          asset('private', { access: { readers: ['User:Jane'] } }),
          asset('public'),
        ]),
      ],
    });
    const list = async (filter = '') => {
      const { body } = await request(server).get(
        `/api/catalog/entities${filter && `?filter=${filter}`}`,
      );
      return body as Entity[];
    };
    const names = (entities: Entity[]) =>
      entities.map(e => e.metadata.name).sort();
    const studioRelations = async () =>
      (await list('kind=group'))[0]?.relations?.map(
        r => `${r.type} ${r.targetRef}`,
      ) ?? [];

    const deadline = Date.now() + 20_000;
    while (
      ((await list()).length < 3 || !(await studioRelations()).length) &&
      Date.now() < deadline
    ) {
      await new Promise(done => setTimeout(done, 100));
    }

    // The broken one, whose list of readers is empty, is left out.
    expect(names(await list())).toEqual(['private', 'public', 'studio']);
    // The group doesn't show that there is a private one.
    expect(await studioRelations()).toEqual([
      'ownerOf mediaasset:default/public',
    ]);
    // Refs can be searched by, however they were written.
    expect(names(await list('spec.access.readers=user:default/jane'))).toEqual([
      'private',
    ]);
    expect(names(await list('spec.owner=group:default/studio'))).toEqual([
      'private',
      'public',
    ]);
  }, 30_000);

  it('adds the assets of a folder', async () => {
    const root = await mkdtemp(join(tmpdir(), 'media-ingest-'));
    try {
      await mkdir(join(root, 'Beach'));
      await writeFile(join(root, 'Beach/clip.mp4'), 'x');
      const past = new Date(Date.now() - 600_000);
      await utimes(join(root, 'Beach/clip.mp4'), past, past);
      const { server } = await startTestBackend({
        features: [
          catalogPlugin,
          mockServices.rootConfig.factory({
            data: {
              media: {
                stores: [{ name: 'nas', type: 'file', root }],
                ingest: [
                  {
                    id: 'nas',
                    store: 'nas',
                    layout: 'folder',
                    defaults: { owner: 'studio' },
                  },
                ],
              },
            },
          }),
          catalogModuleMedia,
        ],
      });
      const deadline = Date.now() + 20_000;
      let status = 0;
      while (status !== 200 && Date.now() < deadline) {
        await new Promise(done => setTimeout(done, 100));
        ({ status } = await request(server).get(
          '/api/catalog/entities/by-name/mediaasset/default/beach',
        ));
      }
      expect(status).toBe(200);
    } finally {
      await rm(root, { recursive: true });
    }
  }, 30_000);

  it('refuses to start if it cannot write YAML beside the files', async () => {
    const store = {
      checkWritable: async () => {
        throw new InputError('Media store nas is read-only');
      },
    } as unknown as MediaStore;
    const start = (writeTo?: object) =>
      startTestBackend({
        features: [
          catalogPlugin,
          mockServices.rootConfig.factory({
            data: {
              media: {
                ingest: [
                  {
                    id: 'films',
                    store: 'nas',
                    layout: 'folder',
                    defaults: { owner: 'studio' },
                    writeTo,
                  },
                ],
              },
            },
          }),
          createServiceFactory({
            service: mediaStoresServiceRef,
            deps: {},
            factory: () => ({ store: () => store, listStores: () => ['nas'] }),
          }),
          catalogModuleMedia,
        ],
      });
    await expect(start({ type: 'sidecar' })).rejects.toThrow(
      "Scan films in media.ingest can't write its YAML: Media store nas is read-only",
    );
    const { server } = await start();
    expect(server).toBeDefined();
  }, 30_000);
});

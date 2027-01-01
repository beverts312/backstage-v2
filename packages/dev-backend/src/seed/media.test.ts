import {
  coreServices,
  createBackendPlugin,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import { gcsServiceRef } from '@beverts312/backstage-plugin-gcs-node';
import {
  MediaFile,
  getMediaAssetSpec,
  getMediaCollectionSpec,
} from '@beverts312/backstage-plugin-media-common';
import { S3Service, s3ServiceRef } from '@beverts312/backstage-plugin-s3-node';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import request from 'supertest';
import { parse } from 'yaml';
import {
  bucketFixturesServiceFactory,
  s3FixturesServiceFactory,
} from './bucketFixtures';

const root = resolvePackagePath('dev-backend', 'examples/media');
const target = resolvePackagePath('dev-backend', 'examples/media.yaml');
const config = parse(
  readFileSync(resolvePackagePath('dev-backend', 'app-config.yaml'), 'utf8'),
);

const entities = [
  ...parseEntityYaml(readFileSync(target), { type: 'file', target }),
].map(result => {
  if (result.type !== 'entity') {
    throw new Error(`Not an entity: ${JSON.stringify(result)}`);
  }
  return result.entity;
});
const collections = entities.flatMap(entity => {
  const spec = getMediaCollectionSpec(entity);
  return spec ? [{ name: entity.metadata.name, spec }] : [];
});
const assets = entities
  .filter(({ kind }) => kind !== 'MediaCollection')
  .map(entity => ({
    name: entity.metadata.name,
    spec: getMediaAssetSpec(entity),
  }));
// Without those of the bucket in the catalog, which storageFixtures.ts fills.
const files = assets
  .flatMap(({ spec }) => (spec?.success ? spec.data.files : []))
  .filter(({ store }) => store !== 'storefront');
const fileOf = ({ store, path: file }: MediaFile) =>
  path.join(root, store, file);

describe('example media', () => {
  it.each([...assets, ...collections])('has a valid $name', ({ spec }) => {
    expect(spec).toEqual({ success: true, data: expect.anything() });
  });

  it('has assets in each collection, and only in those', () => {
    const named = assets
      .flatMap(({ spec }) => (spec?.success && spec.data.relatedTo) || [])
      .filter(ref => ref.startsWith('mediacollection:'));
    expect([...new Set(named)].sort()).toEqual(
      collections.map(({ name }) => `mediacollection:default/${name}`).sort(),
    );
  });

  // The fake GitHub has a file for each, with its name.
  it('has no name twice', () => {
    const names = entities.map(({ metadata }) => metadata.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('has the files that the assets name, and no others', () => {
    expect(files.filter(f => !existsSync(fileOf(f))).map(f => f.path)).toEqual([
      'broken/lost.webm',
    ]);
    for (const file of files.filter(f => f.size !== undefined)) {
      expect([file.path, file.size]).toEqual([
        file.path,
        statSync(fileOf(file)).size,
      ]);
    }
    const onDisk = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => path.join(entry.parentPath, entry.name));
    expect(new Set(onDisk)).toEqual(
      new Set(files.map(fileOf).filter(existsSync)),
    );
    const size = onDisk.reduce((sum, file) => sum + statSync(file).size, 0);
    expect(size).toBeLessThan(5_000_000);
  });

  it('only names stores that are in the config', () => {
    const stores = config.media.stores.map((store: any) => store.name);
    expect(stores).toEqual(expect.arrayContaining(files.map(f => f.store)));
  });
});

describe('signed URLs of the in-memory buckets', () => {
  async function start() {
    let s3: S3Service;
    let gcs: Pick<S3Service, 'bucket'>;
    const { server } = await startTestBackend({
      features: [
        bucketFixturesServiceFactory,
        s3FixturesServiceFactory,
        mockServices.rootConfig.factory({
          data: {
            backend: { baseUrl: 'http://localhost:7007' },
            gcs: config.gcs,
            s3: config.s3,
          },
        }),
        createBackendPlugin({
          pluginId: 'example',
          register(env) {
            env.registerInit({
              deps: {
                s3: s3ServiceRef,
                gcs: gcsServiceRef,
                // So that it is there before the first request.
                http: coreServices.httpRouter,
              },
              async init(deps) {
                s3 = deps.s3;
                gcs = deps.gcs as any;
              },
            });
          },
        }),
      ],
    });
    const get = (url: string) => request(server).get(new URL(url).pathname);
    return {
      get,
      s3: s3!.bucket('example-media'),
      gcs: gcs!.bucket('example-media'),
    };
  }
  const KEY = 'chimes/chimes.mp3';

  it('give the file, whole or by range', async () => {
    const { get, s3, gcs } = await start();
    const url = await s3.signedReadUrl(KEY, {
      expiresIn: 60,
      contentType: 'audio/mpeg',
    });
    const whole = await get(url).buffer().expect(200);
    const bytes = readFileSync(path.join(root, 's3', KEY));
    expect(whole.headers['content-type']).toBe('audio/mpeg');
    expect(whole.headers['content-disposition']).toBeUndefined();
    expect(whole.body.equals(bytes)).toBe(true);

    const part = await get(url).set('Range', 'bytes=10-19').expect(206);
    expect(part.headers['content-range']).toBe(`bytes 10-19/${bytes.length}`);
    expect(part.body.equals(bytes.subarray(10, 20))).toBe(true);
    await get(url).set('Range', `bytes=${bytes.length}-`).expect(416);

    const download = await gcs.signedReadUrl('game-of-life/thumb.jpg', {
      expiresIn: 60,
      contentType: 'image/jpeg',
      download: 'thumb.jpg',
    });
    const { headers } = await get(download).expect(200);
    expect(headers['content-disposition']).toContain('attachment');
    expect(headers['content-type']).toBe('image/jpeg');
  });

  it('stop working, and only work for one file', async () => {
    const { get, s3 } = await start();
    const url = await s3.signedReadUrl(KEY, { expiresIn: 60 });
    await get(`${url}x`).expect(403);
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    try {
      await get(url).expect(403);
    } finally {
      jest.mocked(Date.now).mockRestore();
    }
    await expect(s3.signedReadUrl('../x', { expiresIn: 60 })).rejects.toThrow();
    const missing = await s3.signedReadUrl('nothing', { expiresIn: 60 });
    await get(missing).expect(404);
  });
});

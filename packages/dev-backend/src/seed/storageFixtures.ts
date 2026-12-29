import {
  coreServices,
  createServiceFactory,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { BucketUsage } from '@beverts312/backstage-plugin-storage-common';
import {
  createInMemoryStorageService,
  StorageBucket,
  StorageBucketTarget,
  storageServiceRef,
} from '@beverts312/backstage-plugin-storage-node';
import { readFile } from 'fs/promises';
import { withSignedUrls } from './signedUrls';

/** Files in the buckets of examples/cloud-resources.yaml. The others are empty. */
const FILES: Array<[StorageBucketTarget, Record<string, string>]> = [
  [
    {
      vendor: 'aws',
      bucket: 'example-prod-assets',
      accountId: '123456789012',
    },
    {
      'robots.txt': 'User-agent: *\n',
      'css/site.css': 'body { margin: 0; }\n',
      'js/app.js': "console.log('Hello');\n",
      'js/vendor/library.js': '// A library\n',
    },
  ],
  [
    { vendor: 'google', bucket: 'analytics-exports-4821' },
    {
      'README.md': '# Exports\n',
      '2026/11/visits.csv': 'day,visits\n2026-11-01,42\n',
      '2026/12/visits.csv': 'day,visits\n2026-12-01,57\n',
    },
  ],
];

const GIB = 1024 ** 3;

/** Made up, and not the size of the files above. */
const usage = (): Record<string, BucketUsage> => ({
  'aws/example-prod-assets': {
    reportedAt: new Date().toISOString(),
    bytes: 1700 * GIB,
    classes: [
      { storageClass: 'STANDARD', bytes: 1200 * GIB, monthlyCost: 27.6 },
      { storageClass: 'GLACIER_IR', bytes: 500 * GIB, monthlyCost: 2 },
    ],
    monthlyCost: 29.6,
  },
  // In Europe, where the price isn't known.
  'google/analytics-exports-4821': {
    reportedAt: new Date().toISOString(),
    bytes: 42 * GIB,
    classes: [{ storageClass: 'STANDARD', bytes: 42 * GIB }],
  },
});

/** A media store. Its files are copies of those in examples/media. */
const MEDIA: [StorageBucketTarget, Record<string, string>] = [
  {
    vendor: 'aws',
    bucket: 'example-storefront-media',
    accountId: '333333333333',
  },
  {
    'summer-banner/original.jpg': 'nas/gradient/sunset.jpg',
    'summer-banner/thumb.jpg': 'nas/gradient/thumb.jpg',
  },
];

/**
 * Keeps the buckets that the storage plugin browses in memory, so nothing here can
 * reach a real one. Changes stay until the backend starts again.
 */
export const storageFixturesServiceFactory = createServiceFactory({
  service: storageServiceRef,
  deps: {
    config: coreServices.rootConfig,
    rootHttpRouter: coreServices.rootHttpRouter,
  },
  async factory({ config, rootHttpRouter }) {
    const storage = createInMemoryStorageService({ usage: usage() });
    for (const [target, files] of FILES) {
      const bucket = await storage.connect(target);
      for (const [key, text] of Object.entries(files)) {
        await bucket.put(key, Buffer.from(text), { contentType: 'text/plain' });
      }
    }
    const [mediaTarget, mediaFiles] = MEDIA;
    const mediaBucket = await storage.connect(mediaTarget);
    for (const [key, file] of Object.entries(mediaFiles)) {
      await mediaBucket.put(
        key,
        await readFile(
          resolvePackagePath('dev-backend', 'examples/media', file),
        ),
        { contentType: 'image/jpeg' },
      );
    }

    const opened = new Map<string, StorageBucket>();
    const { bucket: withUrls, router } = withSignedUrls(
      id => opened.get(id)!,
      `${config.getString('backend.baseUrl')}/fixtures/signed-storage`,
    );
    rootHttpRouter.use('/fixtures/signed-storage', router);
    return {
      maxUploadBytes: storage.maxUploadBytes,
      getUsage: target => storage.getUsage(target),
      async connect(target) {
        const id = `${target.vendor}/${target.bucket}`;
        opened.set(id, await storage.connect(target));
        return withUrls(id);
      },
    };
  },
});

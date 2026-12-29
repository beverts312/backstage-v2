import {
  coreServices,
  createServiceFactory,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import {
  createInMemoryGcsService,
  GcsBucket,
  GcsService,
  gcsServiceRef,
} from '@beverts312/backstage-plugin-gcs-node';
import {
  createInMemoryS3Service,
  S3Bucket,
  s3ServiceRef,
} from '@beverts312/backstage-plugin-s3-node';
import express from 'express';
import Router from 'express-promise-router';
import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { withSignedUrls } from './signedUrls';

/** Media assets say what type their files have. */
const ANY_TYPE = 'application/octet-stream';

/** Puts the files of a folder in `examples` in a bucket. */
async function putExamples(
  bucket: GcsBucket | S3Bucket,
  folder: string,
  contentType: string,
) {
  const root = resolvePackagePath('dev-backend', 'examples', folder);
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  for (const entry of entries.filter(e => e.isFile())) {
    const file = path.join(entry.parentPath, entry.name);
    const key = path.relative(root, file).split(path.sep).join('/');
    await bucket.put(key, await readFile(file), { contentType });
  }
}

/** Lets requests list, read, write and delete the files in a bucket. */
export function createBucketFixturesRouter(gcs: GcsService): express.Router {
  const router = Router();
  router.get('/:bucket', async (req, res) => {
    const { objects } = await gcs
      .bucket(req.params.bucket)
      .list({ recursive: true });
    res.json(objects.map(({ key, size, updated }) => ({ key, size, updated })));
  });
  const file = router.route('/:bucket/*');
  const target = (req: express.Request) => {
    const { bucket, 0: key } = req.params as Record<string, string>;
    return { bucket: gcs.bucket(bucket), key };
  };
  file.get(async (req, res) => {
    const { bucket, key } = target(req);
    res.type('text/plain').send(await bucket.download(key));
  });
  file.put(
    // Whatever type it says it is, as curl's default is a form.
    express.raw({ type: () => true, limit: '10mb' }),
    async (req, res) => {
      const { bucket, key } = target(req);
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      await bucket.put(key, body, { contentType: 'text/yaml' });
      res.status(204).end();
    },
  );
  file.delete(async (req, res) => {
    const { bucket, key } = target(req);
    await bucket.delete(key);
    res.status(204).end();
  });
  return router;
}

/**
 * Keeps the buckets of `gcs.buckets` in memory, so nothing here can reach
 * Google Cloud. They have the files in examples/bucket and examples/media/gcs, and
 * can be changed at `/fixtures/gcs`, until the backend starts again.
 */
export const bucketFixturesServiceFactory = createServiceFactory({
  service: gcsServiceRef,
  deps: {
    config: coreServices.rootConfig,
    rootHttpRouter: coreServices.rootHttpRouter,
  },
  async factory({ config, rootHttpRouter }) {
    const gcs = createInMemoryGcsService({ config });
    await putExamples(gcs.bucket('example-catalog'), 'bucket', 'text/yaml');
    await putExamples(gcs.bucket('example-media'), 'media/gcs', ANY_TYPE);
    rootHttpRouter.use('/fixtures/gcs', createBucketFixturesRouter(gcs));
    const { bucket, router } = withSignedUrls(
      name => gcs.bucket(name),
      `${config.getString('backend.baseUrl')}/fixtures/signed-gcs`,
    );
    rootHttpRouter.use('/fixtures/signed-gcs', router);
    return { bucket, listBuckets: () => gcs.listBuckets() };
  },
});

/**
 * Keeps the buckets of `s3.buckets` in memory, so nothing here can reach S3. One has
 * the files in examples/media/s3.
 */
export const s3FixturesServiceFactory = createServiceFactory({
  service: s3ServiceRef,
  deps: {
    config: coreServices.rootConfig,
    rootHttpRouter: coreServices.rootHttpRouter,
  },
  async factory({ config, rootHttpRouter }) {
    const s3 = createInMemoryS3Service({ config });
    await putExamples(s3.bucket('example-media'), 'media/s3', ANY_TYPE);
    const { bucket, router } = withSignedUrls(
      name => s3.bucket(name),
      `${config.getString('backend.baseUrl')}/fixtures/signed-s3`,
    );
    rootHttpRouter.use('/fixtures/signed-s3', router);
    return { bucket, listBuckets: () => s3.listBuckets() };
  },
});

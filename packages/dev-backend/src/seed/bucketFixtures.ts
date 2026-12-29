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
import express from 'express';
import Router from 'express-promise-router';
import { readdir, readFile } from 'fs/promises';
import path from 'path';

/** The bucket in the dev app config, under `gcs.buckets`. */
const EXAMPLE_BUCKET = 'example-catalog';

async function putExamples(bucket: GcsBucket) {
  const root = resolvePackagePath('dev-backend', 'examples/bucket');
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  for (const entry of entries.filter(e => e.isFile())) {
    const file = path.join(entry.parentPath, entry.name);
    const key = path.relative(root, file).split(path.sep).join('/');
    await bucket.put(key, await readFile(file), { contentType: 'text/yaml' });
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
 * Google Cloud. One has the files in examples/bucket. They can be changed at
 * `/fixtures/gcs`, until the backend starts again.
 */
export const bucketFixturesServiceFactory = createServiceFactory({
  service: gcsServiceRef,
  deps: {
    config: coreServices.rootConfig,
    rootHttpRouter: coreServices.rootHttpRouter,
  },
  async factory({ config, rootHttpRouter }) {
    const gcs = createInMemoryGcsService({ config });
    await putExamples(gcs.bucket(EXAMPLE_BUCKET));
    rootHttpRouter.use('/fixtures/gcs', createBucketFixturesRouter(gcs));
    return gcs;
  },
});

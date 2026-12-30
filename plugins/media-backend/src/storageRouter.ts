import { HttpAuthService, LoggerService } from '@backstage/backend-plugin-api';
import {
  MediaFilesystemInfo,
  MediaStorageInfo,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaDefaults,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import express from 'express';
import Router from 'express-promise-router';

/** A network share that is gone can take minutes to say so. */
const TIMEOUT_MS = 5_000;

/**
 * Serves `GET /storage`: the default buckets and the mounted file systems, by their entity
 * refs. Assets name them too, so everyone who is signed in may know them. What is in the
 * catalog about them isn't here.
 */
export function createStorageRouter(options: {
  defaults: MediaDefaults;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  stores: MediaStoresService;
}): express.Router {
  const { httpAuth, logger, stores } = options;
  const { entityBucket, proxyBucket, thumbnailBucket } = options.defaults;
  const router = Router();

  async function check(ref: string): Promise<MediaFilesystemInfo> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const store = await stores.store(ref);
      await Promise.race([
        store.list({ maxResults: 1 }),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('It did not answer in time')),
            TIMEOUT_MS,
          );
        }),
      ]);
      return { ref, isAvailable: true };
    } catch (error) {
      logger.warn(`Could not read ${ref}: ${(error as Error).message}`);
      return { ref, isAvailable: false };
    } finally {
      clearTimeout(timer);
    }
  }

  router.get('/storage', async (req, res) => {
    await httpAuth.credentials(req, { allow: ['user'] });
    const refs = await stores.listFilesystems();
    const body: MediaStorageInfo = {
      entityBucket,
      proxyBucket,
      thumbnailBucket,
      ...(refs.length && { fileSystems: await Promise.all(refs.map(check)) }),
    };
    res.json(body);
  });
  return router;
}

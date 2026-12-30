import {
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  MEDIA_ASSET_KIND,
  MediaFilesystemInfo,
  MediaStorageInfo,
  MediaStorageUsage,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaDefaults,
  MediaStoreLocation,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { storageUsageReadPermission } from '@beverts312/backstage-plugin-storage-common';
import { StorageCostEstimator } from '@beverts312/backstage-plugin-storage-node';
import express from 'express';
import Router from 'express-promise-router';
import { getStorageUsage } from './storageUsage';

/** A network share that is gone can take minutes to say so. */
const TIMEOUT_MS = 5_000;

/**
 * Serves `GET /storage`: the default buckets and the mounted file systems, by their entity
 * refs. Assets name them too, so everyone who is signed in may know them. What is in the
 * catalog about them isn't here.
 *
 * `GET /storage/usage` is how much the files of assets take up in each location. It only
 * counts the assets that the user may see, so it says nothing of others.
 */
export function createStorageRouter(options: {
  catalog: CatalogService;
  /** The stores in `media.stores`. */
  configured: Map<string, MediaStoreLocation>;
  defaults: MediaDefaults;
  estimateCost: StorageCostEstimator;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  stores: MediaStoresService;
}): express.Router {
  const { catalog, configured, estimateCost } = options;
  const { httpAuth, logger, permissions, stores } = options;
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

  router.get('/storage/usage', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const [[decision], { items: assets }, { items: entities }] =
      await Promise.all([
        permissions.authorize([{ permission: storageUsageReadPermission }], {
          credentials,
        }),
        catalog.getEntities(
          {
            filter: { kind: MEDIA_ASSET_KIND },
            fields: [
              ...['apiVersion', 'kind', 'spec'],
              ...['metadata.name', 'metadata.namespace'],
            ],
          },
          { credentials },
        ),
        catalog.getEntities(
          {
            filter: { kind: 'Resource', 'spec.type': ['bucket', 'filesystem'] },
            fields: ['apiVersion', 'kind', 'metadata', 'spec'],
          },
          { credentials },
        ),
      ]);
    const hasCosts = decision.result === AuthorizeResult.ALLOW;
    const body: MediaStorageUsage = {
      locations: getStorageUsage({
        ...{ assets, configured, entities },
        ...(hasCosts && { estimateCost }),
      }),
      hasCosts,
    };
    res.set('Cache-Control', 'no-store').json(body);
  });
  return router;
}

import {
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  Entity,
  KubernetesValidatorFunctions,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  MEDIA_ASSET_KIND,
  MediaDeriveInfo,
  getMediaAssetSpec,
  mediaAssetUpdatePermission,
} from '@beverts312/backstage-plugin-media-common';
import {
  MediaDerivePlan,
  MediaDeriver,
  MediaStoresService,
  getMediaScanId,
} from '@beverts312/backstage-plugin-media-node';
import express from 'express';
import Router from 'express-promise-router';

const NOTHING: MediaDeriveInfo = {
  missing: [],
  isArriving: false,
  state: 'idle',
};

/**
 * Serves `/derived/:namespace/:name` to editors of an asset: `GET` says which files can
 * be made for it, and `POST` has them made.
 */
export function createDeriveRouter(options: {
  catalog: CatalogService;
  deriver: MediaDeriver;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  stores: MediaStoresService;
}): express.Router {
  const { catalog, deriver, httpAuth, logger, permissions, stores } = options;
  const router = Router();

  /** The asset, as the user who asks, and whether they may edit it. */
  async function findAsset(req: express.Request) {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const { namespace, name } = req.params;
    const ref = stringifyEntityRef({ kind: MEDIA_ASSET_KIND, namespace, name });
    const entity =
      KubernetesValidatorFunctions.isValidNamespace(namespace.toLowerCase()) &&
      KubernetesValidatorFunctions.isValidObjectName(name)
        ? await catalog.getEntityByRef(ref, { credentials })
        : undefined;
    if (!entity) {
      throw new NotFoundError('Media asset not found');
    }
    const [{ result }] = await permissions.authorize(
      [{ permission: mediaAssetUpdatePermission, resourceRef: ref }],
      { credentials },
    );
    return { entity, ref, canEdit: result === AuthorizeResult.ALLOW };
  }

  /** What can be made, without what is there already but not in the catalog yet. */
  async function inspect(entity: Entity, ref: string) {
    const spec = getMediaAssetSpec(entity);
    const wanted = spec?.success
      ? deriver.plan(getMediaScanId(entity), spec.data)
      : undefined;
    if (!wanted?.thumbnail && !wanted?.proxy) {
      return undefined;
    }
    try {
      const store = stores.store(wanted.store);
      const [source, thumbnail, proxy] = await Promise.all(
        [wanted.source.path, wanted.thumbnail, wanted.proxy].map(path =>
          path ? store.head(path) : undefined,
        ),
      );
      if (!source) {
        return undefined;
      }
      const plan: MediaDerivePlan = {
        ...wanted,
        thumbnail: thumbnail ? undefined : wanted.thumbnail,
        proxy: proxy ? undefined : wanted.proxy,
      };
      return {
        plan,
        etag: source.etag,
        missing: (['thumbnail', 'proxy'] as const).filter(kind => plan[kind]),
        isArriving: Boolean(thumbnail || proxy),
      };
    } catch (error) {
      // Its message could say where the file is.
      logger.warn(
        `Failed to look for files of ${ref}: ${(error as Error).name}`,
      );
      throw new ServiceUnavailableError('The files cannot be read right now');
    }
  }

  router.get('/derived/:namespace/:name', async (req, res) => {
    const { entity, ref, canEdit } = await findAsset(req);
    const found = canEdit ? await inspect(entity, ref) : undefined;
    if (!found) {
      res.json(NOTHING);
      return;
    }
    const { plan, etag, missing, isArriving } = found;
    let info: MediaDeriveInfo;
    try {
      const { state, isCurrent, reason } = await deriver.getStatus(plan, etag);
      info =
        state === 'failed' && isCurrent && missing.length
          ? { missing, isArriving, state, reason }
          : {
              missing,
              isArriving,
              state: state === 'running' ? 'running' : 'idle',
            };
    } catch (error) {
      logger.warn(`Failed to ask Temporal about ${ref}`, error as Error);
      info = { missing, isArriving, state: 'unavailable' };
    }
    res.json(info);
  });

  router.post('/derived/:namespace/:name', async (req, res) => {
    const { entity, ref, canEdit } = await findAsset(req);
    if (!canEdit) {
      throw new NotAllowedError('Only editors of the asset can do this');
    }
    const found = await inspect(entity, ref);
    if (!found?.missing.length) {
      throw new ConflictError('There is nothing to make for this asset');
    }
    const { plan, etag, missing, isArriving } = found;
    try {
      await deriver.start(plan, etag);
    } catch (error) {
      logger.warn(`Failed to ask Temporal for files of ${ref}`, error as Error);
      throw new ServiceUnavailableError("Temporal can't be reached right now");
    }
    const info: MediaDeriveInfo = { missing, isArriving, state: 'running' };
    res.status(202).json(info);
  });

  return router;
}

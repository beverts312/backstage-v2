import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  RELATION_HAS_MEMBER,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotAllowedError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MEDIA_ASSET_KIND,
  MediaAssetEditInfo,
  MediaAssetSharing,
  getMediaAssetAdmins,
  mediaAssetAccessUpdatePermission,
  mediaAssetUpdatePermission,
  parseMediaAssetChange,
} from '@beverts312/backstage-plugin-media-common';
import express from 'express';
import Router from 'express-promise-router';
import { createAssetFinder } from '../asset';
import { MediaEditor } from './MediaEditor';

const PERMISSIONS = [
  mediaAssetUpdatePermission,
  mediaAssetAccessUpdatePermission,
];

/**
 * Serves `/details/:namespace/:name` to editors of an asset: `GET` gives what its YAML
 * says, and `PUT` changes that.
 */
export function createEditRouter(options: {
  auditor: AuditorService;
  catalog: CatalogService;
  editor: MediaEditor;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
}): express.Router {
  const { auditor, catalog, editor } = options;
  const router = Router();
  const find = createAssetFinder(options);

  async function findToEdit(req: express.Request) {
    const { can, ...asset } = await find(req, PERMISSIONS);
    const [canEdit, canShare] = can;
    if (!canEdit) {
      throw new NotAllowedError('Only editors of the asset can do this');
    }
    return { ...asset, canShare };
  }

  /** A typo in the owner could otherwise leave an asset that nobody can manage. */
  async function checkAdmins(
    sharing: MediaAssetSharing,
    credentials: BackstageCredentials,
  ) {
    const { items } = await catalog.getEntitiesByRefs(
      { entityRefs: getMediaAssetAdmins(sharing) },
      { credentials },
    );
    const isSomeone = items.some(
      entity =>
        entity?.kind === 'User' ||
        (entity?.kind === 'Group' &&
          entity.relations?.some(({ type }) => type === RELATION_HAS_MEMBER)),
    );
    if (!isSomeone) {
      throw new InputError(
        'Nobody could manage this asset then. Its owner or one of its admins must be a user, or a group with members, in the catalog',
      );
    }
  }

  router.get('/details/:namespace/:name', async (req, res) => {
    const { entity, canShare } = await findToEdit(req);
    const info = await editor.get(entity);
    const body: MediaAssetEditInfo = info.isEditable
      ? { ...info, canShare }
      : info;
    res.json(body);
  });

  router.put('/details/:namespace/:name', express.json(), async (req, res) => {
    const { namespace, name } = req.params;
    const event = await auditor.createEvent({
      eventId: 'asset-update',
      severityLevel: 'medium',
      request: req,
      meta: {
        asset: stringifyEntityRef({ kind: MEDIA_ASSET_KIND, namespace, name }),
      },
    });
    try {
      const { entity, credentials, canShare } = await findToEdit(req);
      const { version, change: input } = req.body ?? {};
      if (typeof version !== 'string') {
        throw new InputError('version: Must be the one that was changed');
      }
      const change = parseMediaAssetChange(input, namespace);
      if (!change.success) {
        throw new InputError(
          change.problems
            .map(({ path, message }) => `${path}: ${message}`)
            .join('; '),
        );
      }
      if (change.data.sharing && !canShare) {
        throw new NotAllowedError(
          'Only the owner and admins of the asset can change its owner and access',
        );
      }
      const result = await editor.update(
        entity,
        version,
        change.data,
        credentials.principal.userEntityRef,
        sharing => checkAdmins(sharing, credentials),
      );
      // Which fields, and never what is in them.
      await event.success({ meta: { ...result } });
      res.json(result);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}

import {
  AuditorService,
  AuthService,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  MediaCollectionResult,
  mediaCollectionCreatePermission,
  parseMediaCollectionRequest,
} from '@beverts312/backstage-plugin-media-common';
import express from 'express';
import Router from 'express-promise-router';
import { addEntity, requireEntityBucket } from '../addEntity';
import { checkAdmins } from '../checkAdmins';
import { EntityBucket } from '../EntityBucket';

/** Serves `POST /collections`, which creates a collection for those who may. */
export function createCollectionRouter(options: {
  auditor: AuditorService;
  auth: AuthService;
  catalog: CatalogService;
  /** Undefined if there is no `media.defaults.entityBucket`. */
  entities?: EntityBucket;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
}): express.Router {
  const { auditor, auth, catalog, httpAuth, logger, permissions } = options;
  const router = Router();

  router.post('/collections', express.json(), async (req, res) => {
    const event = await auditor.createEvent({
      eventId: 'collection-create',
      severityLevel: 'medium',
      request: req,
    });
    try {
      const credentials = await httpAuth.credentials(req, { allow: ['user'] });
      const [{ result: decision }] = await permissions.authorize(
        [{ permission: mediaCollectionCreatePermission }],
        { credentials },
      );
      if (decision !== AuthorizeResult.ALLOW) {
        throw new NotAllowedError(
          `Needs the permission ${mediaCollectionCreatePermission.name}`,
        );
      }
      const parsed = parseMediaCollectionRequest(req.body);
      if (!parsed.success) {
        throw new InputError(
          parsed.problems
            .map(({ path, message }) =>
              path ? `${path}: ${message}` : message,
            )
            .join('; '),
        );
      }
      const { title, description, sharing } = parsed.data;
      const entities = requireEntityBucket(options.entities, 'collection');
      await entities.check();
      await checkAdmins(catalog, sharing, credentials, 'collection');
      const body: MediaCollectionResult = await addEntity(
        { auth, catalog, entities, logger },
        'collection',
        {
          title,
          metadata: { title, ...(description && { description }) },
          spec: {
            owner: sharing.owner,
            ...(sharing.access && { access: sharing.access }),
          },
        },
      );
      await event.success({ meta: { collection: body.entityRef } });
      res.status(201).json(body);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}

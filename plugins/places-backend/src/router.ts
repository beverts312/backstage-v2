import {
  AuditorService,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { placesPlacementWritePermission } from '@beverts312/backstage-plugin-places-common';
import express from 'express';
import { CatalogRefresher } from './CatalogRefresher';
import { PlacementEditor } from './PlacementEditor';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  auditor: AuditorService;
  catalog: CatalogService;
  editor: PlacementEditor;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  refresher: CatalogRefresher;
}

function parseRef(value: string): string {
  try {
    return stringifyEntityRef(parseEntityRef(value));
  } catch (error) {
    throw new InputError((error as Error).message);
  }
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { auditor, catalog, editor, httpAuth, permissions, refresher } =
    options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.put('/placement', async (req, res) => {
    const request = req as express.Request;
    const event = await auditor.createEvent({
      eventId: 'placement-update',
      severityLevel: 'medium',
      request,
      meta: { ...req.body },
    });
    try {
      // Only users, as commits say who made them.
      const credentials = await httpAuth.credentials(request, {
        allow: ['user'],
      });
      const [{ result }] = await permissions.authorize(
        [{ permission: placesPlacementWritePermission }],
        { credentials },
      );
      if (result !== AuthorizeResult.ALLOW) {
        throw new NotAllowedError(
          `Needs the permission ${placesPlacementWritePermission.name}`,
        );
      }
      const { repo } = editor;
      const entityRef = parseRef(req.body.entityRef);
      const placeRef = req.body.placeRef && parseRef(req.body.placeRef);
      const entity = await catalog.getEntityByRef(entityRef, { credentials });
      if (!entity) {
        throw new NotFoundError(`${entityRef} is not in the catalog`);
      }
      const { commitUrl } = await editor.setPlace(
        entity,
        placeRef,
        credentials.principal.userEntityRef,
      );
      if (commitUrl) {
        await refresher.refresh(repo);
      }
      await event.success({ meta: { commitUrl } });
      res.json({ commitUrl });
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}

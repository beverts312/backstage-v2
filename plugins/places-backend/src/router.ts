import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  LayoutsQuery,
  parsePlaceLayout,
  PLACE_KIND,
  placesLayoutWritePermission,
  placesPlacementWritePermission,
  StoredLayouts,
} from '@beverts312/backstage-plugin-places-common';
import express from 'express';
import { CatalogRefresher } from './CatalogRefresher';
import { LayoutStore } from './LayoutStore';
import { PlacementEditor } from './PlacementEditor';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  auditor: AuditorService;
  catalog: CatalogService;
  editor: PlacementEditor;
  httpAuth: HttpAuthService;
  layouts: LayoutStore;
  logger: LoggerService;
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
  const {
    auditor,
    catalog,
    editor,
    httpAuth,
    layouts,
    logger,
    permissions,
    refresher,
  } = options;
  const router = await createOpenApiRouter({
    // Enough for the layouts of a large building.
    middleware: [express.json({ limit: '2mb' })],
  });

  /** Only users, as commits and layouts say who made them. */
  async function authorizeUser(
    request: express.Request,
    permission: BasicPermission,
  ) {
    const credentials = await httpAuth.credentials(request, {
      allow: ['user'],
    });
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Needs the permission ${permission.name}`);
    }
    return credentials;
  }

  /** The places that the caller can read, by their refs. */
  async function getReadablePlaces(
    placeRefs: string[],
    credentials: BackstageCredentials,
  ) {
    const isPlaceRef = (ref: string) =>
      ref.startsWith(`${PLACE_KIND.toLocaleLowerCase('en-US')}:`);
    const refs = [...new Set(placeRefs)].filter(isPlaceRef);
    const { items } = refs.length
      ? await catalog.getEntitiesByRefs(
          {
            entityRefs: refs,
            fields: ['apiVersion', 'kind', 'metadata', 'spec'],
          },
          { credentials },
        )
      : { items: [] };
    return new Map(
      items.flatMap((entity, i) => (entity ? [[refs[i], entity]] : [])),
    );
  }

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
      const credentials = await authorizeUser(
        request,
        placesPlacementWritePermission,
      );
      const user = credentials.principal.userEntityRef;
      const { repo } = editor;
      const entityRef = parseRef(req.body.entityRef);
      const placeRef = req.body.placeRef && parseRef(req.body.placeRef);
      const entity = await catalog.getEntityByRef(entityRef, { credentials });
      if (!entity) {
        throw new NotFoundError(`${entityRef} is not in the catalog`);
      }
      const { commitUrl } = await editor.setPlace(entity, placeRef, user);
      try {
        await layouts.removeItem(entityRef, placeRef, user);
      } catch (error) {
        // It was moved. A position where it no longer is does nothing.
        logger.warn(
          `Could not remove the old position of ${entityRef}: ${
            (error as Error).message
          }`,
        );
      }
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

  router.post('/layouts/query', async (req, res) => {
    const credentials = await httpAuth.credentials(req as express.Request);
    const { placeRefs } = req.body as LayoutsQuery;
    const readable = await getReadablePlaces(
      placeRefs.map(parseRef),
      credentials,
    );
    const found = await layouts.get([...readable.keys()]);
    res.json({ layouts: found as StoredLayouts['layouts'] });
  });

  router.put('/layouts', async (req, res) => {
    const request = req as express.Request;
    const changes = (req.body as StoredLayouts).layouts;
    const event = await auditor.createEvent({
      eventId: 'layouts-update',
      severityLevel: 'medium',
      request,
      // Not the measurements, which are private.
      meta: { placeRefs: changes?.map(({ placeRef }) => placeRef) },
    });
    try {
      const credentials = await authorizeUser(
        request,
        placesLayoutWritePermission,
      );
      const refs = changes.map(({ placeRef }) => parseRef(placeRef));
      const duplicate = refs.find((ref, i) => refs.indexOf(ref) !== i);
      if (duplicate) {
        throw new InputError(`${duplicate} is there more than once`);
      }
      const places = await getReadablePlaces(refs, credentials);
      const valid = changes.map(({ version, layout }, i) => {
        const placeRef = refs[i];
        const place = places.get(placeRef);
        if (!place) {
          throw new NotFoundError(`${placeRef} is not a place in the catalog`);
        }
        const parsed = parsePlaceLayout(place, layout);
        if (!parsed.success) {
          throw new InputError(`${placeRef}: ${parsed.errors.join('; ')}`);
        }
        return { placeRef, version, layout: parsed.data };
      });
      const saved = await layouts.save(
        valid,
        credentials.principal.userEntityRef,
      );
      await event.success();
      res.json({
        layouts: saved.map(({ placeRef, version }) => ({ placeRef, version })),
      });
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}

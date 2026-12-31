import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  parseEntityRef,
  RELATION_PART_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  getPlaceSpec,
  isBuilding,
  LayoutRestore,
  LayoutsQuery,
  parsePlaceLayout,
  PLACE_KIND,
  Placement,
  PlacementChange,
  placesLayoutWritePermission,
  placesPlacementWritePermission,
  StoredLayouts,
} from '@beverts312/backstage-plugin-places-common';
import express from 'express';
import { CatalogRefresher } from './CatalogRefresher';
import { LayoutSave, LayoutStore } from './LayoutStore';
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

/** How many saves there are in one response. */
const HISTORY_LIMIT = 50;

const toResponse = (save: LayoutSave) => ({
  ...save,
  savedAt: save.savedAt.toISOString(),
});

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

  /** The refs of a building and its rooms and outdoor places. */
  async function getPlacesOfBuilding(
    ref: string,
    credentials: BackstageCredentials,
  ): Promise<string[]> {
    const buildingRef = parseRef(ref);
    const building = (await getReadablePlaces([buildingRef], credentials)).get(
      buildingRef,
    );
    if (!building || !isBuilding(building)) {
      throw new NotFoundError(
        `${buildingRef} is not a building in the catalog`,
      );
    }
    const { items } = await catalog.getEntities(
      {
        filter: {
          kind: PLACE_KIND,
          'spec.type': ['room', 'outdoor'],
          [`relations.${RELATION_PART_OF}`]: buildingRef,
        },
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      },
      { credentials },
    );
    const parts = items.filter(entity => {
      const spec = getPlaceSpec(entity);
      return (
        spec?.success &&
        spec.data.type !== 'building' &&
        spec.data.parent === buildingRef
      );
    });
    return [buildingRef, ...parts.map(part => stringifyEntityRef(part))];
  }

  /** Throws if it changed none of the places. */
  async function getSave(placeRefs: string[], id: number) {
    const [save] = await layouts.getSaves(placeRefs, { id, limit: 1 });
    if (!save) {
      throw new NotFoundError(`The layout has no version ${id}`);
    }
    return toResponse(save);
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  /** All or none of them, with an audit event for each. */
  async function setPlaces(
    request: express.Request,
    placements: Placement[],
  ): Promise<PlacementChange> {
    const events = await Promise.all(
      placements.map(({ entityRef, placeRef }) =>
        auditor.createEvent({
          eventId: 'placement-update',
          severityLevel: 'medium',
          request,
          meta: { entityRef, placeRef },
        }),
      ),
    );
    try {
      const credentials = await authorizeUser(
        request,
        placesPlacementWritePermission,
      );
      const user = credentials.principal.userEntityRef;
      const { repo } = editor;
      const byRef = new Map(
        placements.map(({ entityRef, placeRef }) => [
          parseRef(entityRef),
          placeRef === undefined ? undefined : parseRef(placeRef),
        ]),
      );
      if (byRef.size < placements.length) {
        throw new InputError('Something is there more than once');
      }
      const entityRefs = [...byRef.keys()];
      const { items } = await catalog.getEntitiesByRefs(
        { entityRefs },
        { credentials },
      );
      const { commitUrl } = await editor.setPlaces(
        entityRefs.map((entityRef, i) => ({
          entityRef,
          entity: items[i],
          placeRef: byRef.get(entityRef),
        })),
        user,
      );
      try {
        await layouts.removeMoved(byRef, user);
      } catch (error) {
        // They were moved. A position where something no longer is does nothing.
        logger.warn(
          `Could not remove the old positions of ${entityRefs.join(', ')}: ${
            (error as Error).message
          }`,
        );
      }
      if (commitUrl) {
        await refresher.refresh(repo);
      }
      await Promise.all(
        events.map(event => event.success({ meta: { commitUrl } })),
      );
      return { commitUrl };
    } catch (error) {
      await Promise.all(
        events.map(event => event.fail({ error: error as Error })),
      );
      throw error;
    }
  }

  router.put('/placement', async (req, res) => {
    res.json(await setPlaces(req as express.Request, [req.body]));
  });

  router.put('/placements', async (req, res) => {
    res.json(await setPlaces(req as express.Request, req.body.placements));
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
      res.json({ layouts: saved });
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  router.get('/layouts/history', async (req, res) => {
    const credentials = await httpAuth.credentials(
      req as unknown as express.Request,
    );
    const { buildingRef, before } = req.query;
    const saves = await layouts.getSaves(
      await getPlacesOfBuilding(buildingRef, credentials),
      { before, limit: HISTORY_LIMIT + 1 },
    );
    res.json({
      saves: saves.slice(0, HISTORY_LIMIT).map(toResponse),
      hasMore: saves.length > HISTORY_LIMIT,
    });
  });

  router.get('/layouts/history/:saveId', async (req, res) => {
    const credentials = await httpAuth.credentials(
      req as unknown as express.Request,
    );
    const placeRefs = await getPlacesOfBuilding(
      req.query.buildingRef,
      credentials,
    );
    const save = await getSave(placeRefs, req.params.saveId);
    const found = await layouts.getAt(placeRefs, save.id);
    res.json({ save, layouts: found as StoredLayouts['layouts'] });
  });

  router.post('/layouts/restore', async (req, res) => {
    const request = req as express.Request;
    const { buildingRef, saveId } = req.body as LayoutRestore;
    const event = await auditor.createEvent({
      eventId: 'layouts-restore',
      severityLevel: 'medium',
      request,
      meta: { buildingRef, saveId },
    });
    try {
      const credentials = await authorizeUser(
        request,
        placesLayoutWritePermission,
      );
      const placeRefs = await getPlacesOfBuilding(buildingRef, credentials);
      await getSave(placeRefs, saveId);
      const saved = await layouts.restore(
        placeRefs,
        saveId,
        credentials.principal.userEntityRef,
      );
      await event.success();
      res.json({ layouts: saved });
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  return router;
}

import { HttpAuthService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef, UserEntity } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getMapQuery,
  Location,
} from '@beverts312/backstage-plugin-maps-common';
import express from 'express';
import { PositionFinder } from './PositionFinder';
import { createOpenApiRouter } from './schema/openapi';

const BUILDINGS = { kind: 'Place', 'spec.type': 'building' };
const PEOPLE = { kind: 'User', 'metadata.namespace': 'people' };

export interface RouterOptions {
  catalog: CatalogService;
  /** Whether people may be on the map. */
  people: boolean;
  finder: PositionFinder;
  httpAuth: HttpAuthService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { catalog, people, finder, httpAuth } = options;
  const router = await createOpenApiRouter();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/locations', async (req, res) => {
    // Not for services, which may see every person.
    const credentials = await httpAuth.credentials(req as express.Request, {
      allow: ['user'],
    });
    // As the user, so that the catalog leaves out what they may not see.
    const { items } = await catalog.getEntities(
      {
        filter: people ? [BUILDINGS, PEOPLE] : [BUILDINGS],
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      },
      { credentials },
    );
    const locations = items.flatMap((entity): Location[] => {
      const address = getMapQuery(entity, { people });
      const { name, title } = entity.metadata;
      const isUser = entity.kind.toLocaleLowerCase('en-US') === 'user';
      const profile = isUser ? (entity as UserEntity).spec.profile : undefined;
      return address
        ? [
            {
              entityRef: stringifyEntityRef(entity),
              type: isUser ? 'person' : 'building',
              title: title ?? profile?.displayName ?? name,
              address,
            },
          ]
        : [];
    });
    const positions = await finder.find(locations.map(l => l.address));
    res.json({
      items: locations
        .map(location => ({
          ...location,
          position: positions.get(location.address),
        }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    });
  });

  return router;
}

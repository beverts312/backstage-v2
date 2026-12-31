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
const CONTACTS = { kind: 'User', 'metadata.namespace': 'contacts' };

export interface RouterOptions {
  catalog: CatalogService;
  /** Whether contacts may be on the map. */
  contacts: boolean;
  finder: PositionFinder;
  httpAuth: HttpAuthService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { catalog, contacts, finder, httpAuth } = options;
  const router = await createOpenApiRouter();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/locations', async (req, res) => {
    // Not for services, which may see every contact.
    const credentials = await httpAuth.credentials(req as express.Request, {
      allow: ['user'],
    });
    // As the user, so that the catalog leaves out what they may not see.
    const { items } = await catalog.getEntities(
      {
        filter: contacts ? [BUILDINGS, CONTACTS] : [BUILDINGS],
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      },
      { credentials },
    );
    const locations = items.flatMap((entity): Location[] => {
      const address = getMapQuery(entity, { contacts });
      const { name, title } = entity.metadata;
      const isUser = entity.kind.toLocaleLowerCase('en-US') === 'user';
      const profile = isUser ? (entity as UserEntity).spec.profile : undefined;
      return address
        ? [
            {
              entityRef: stringifyEntityRef(entity),
              type: isUser ? 'contact' : 'building',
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

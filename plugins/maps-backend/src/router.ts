import { HttpAuthService } from '@backstage/backend-plugin-api';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import {
  Entity,
  KubernetesValidatorFunctions,
  parseEntityRef,
  stringifyEntityRef,
  UserEntity,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getMapQuery,
  LocatedMedia,
  Location,
} from '@beverts312/backstage-plugin-maps-common';
import {
  getMediaAssetLocation,
  MEDIA_ASSET_KIND,
  MediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import express from 'express';
import { PositionFinder } from './PositionFinder';
import { createOpenApiRouter } from './schema/openapi';

const BUILDINGS = { kind: 'Place', 'spec.type': 'building' };
/** Where the location of a media asset can be. Both have to be there if one is. */
const MEDIA_LOCATIONS = [
  'spec.location.latitude',
  'spec.metadata.location.latitude',
];
const PEOPLE = { kind: 'User', 'metadata.namespace': 'people' };

function parseRef(text: string): string {
  try {
    const ref = parseEntityRef(text);
    // Parsing takes `user:a/b/c`, which no entity can have.
    if (
      !KubernetesValidatorFunctions.isValidObjectName(ref.name) ||
      !KubernetesValidatorFunctions.isValidNamespace(
        ref.namespace.toLowerCase(),
      )
    ) {
      throw new TypeError('Invalid name or namespace');
    }
    return stringifyEntityRef(ref);
  } catch {
    throw new InputError(
      'relatedTo: Must be an entity ref, such as mediacollection:default/summer-2026',
    );
  }
}

function toLocatedMedia(entity: Entity): LocatedMedia[] {
  // The catalog only has valid ones, and this has only some of the fields.
  const found = getMediaAssetLocation(
    entity.spec as Pick<MediaAssetSpec, 'location' | 'metadata'>,
  );
  const { name, title = name } = entity.metadata;
  return found
    ? [
        {
          entityRef: stringifyEntityRef(entity),
          title,
          latitude: found.location.latitude,
          longitude: found.location.longitude,
        },
      ]
    : [];
}

export interface RouterOptions {
  catalog: CatalogService;
  /** Whether people may be on the map. */
  people: boolean;
  /** Whether media assets may be on the map. */
  media: boolean;
  finder: PositionFinder;
  httpAuth: HttpAuthService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { catalog, people, media, finder, httpAuth } = options;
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
          lookupFailed: positions.has(location.address) ? undefined : true,
        }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    });
  });

  router.get('/media', async (req, res) => {
    // Not for services, which may see every asset.
    const credentials = await httpAuth.credentials(req as express.Request, {
      allow: ['user'],
    });
    const { relatedTo } = req.query;
    const related: Record<string, string> =
      relatedTo === undefined ? {} : { 'spec.relatedTo': parseRef(relatedTo) };
    if (!media) {
      res.json({ items: [] });
      return;
    }
    // As the user, so that the catalog leaves out what they may not see.
    const { items } = await catalog.getEntities(
      {
        // Any of these. One that has both is there once.
        filter: MEDIA_LOCATIONS.map(field => ({
          kind: MEDIA_ASSET_KIND,
          [field]: CATALOG_FILTER_EXISTS,
          ...related,
        })),
        // There can be thousands, and files and metadata are most of each.
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.title',
          'spec.location',
          'spec.metadata.location',
        ],
      },
      { credentials },
    );
    res.json({
      items: items
        .flatMap(toLocatedMedia)
        .sort((a, b) => a.title.localeCompare(b.title)),
    });
  });

  return router;
}

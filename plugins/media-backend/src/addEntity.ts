import { randomBytes } from 'crypto';
import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { entityToYaml } from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  MEDIA_ASSET_API_VERSION,
  MEDIA_ASSET_KIND,
  MEDIA_COLLECTION_KIND,
} from '@beverts312/backstage-plugin-media-common';
import { EntityBucket, EntityType } from './EntityBucket';
import { toEntityName } from './import/names';

/** How many names to try: `beach`, and then ones such as `beach-3f9a1c07`. */
const ATTEMPTS = 5;
const KINDS = { asset: MEDIA_ASSET_KIND, collection: MEDIA_COLLECTION_KIND };

/** Throws if there is no `media.defaults.entityBucket`. */
export function requireEntityBucket(
  entities: EntityBucket | undefined,
  type: EntityType,
): EntityBucket {
  if (!entities) {
    throw new InputError(
      `Backstage has no place for new ${type}s. Set media.defaults.entityBucket in the app config`,
    );
  }
  return entities;
}

/**
 * Writes the YAML of a new asset or collection to the default entity bucket, with a name
 * that is free. It never replaces anything.
 */
export async function addEntity(
  services: {
    auth: AuthService;
    catalog: CatalogService;
    entities: EntityBucket;
    logger: LoggerService;
  },
  type: EntityType,
  entity: {
    /** What its name is made of. */
    title: string;
    /** Without the name. */
    metadata: object;
    spec: object;
  },
): Promise<{ entityRef: string; source: string }> {
  const { auth, catalog, entities, logger } = services;
  const kind = KINDS[type];

  /** Also by those that the user can't see, without saying so. */
  async function isTaken(name: string, entityRef: string): Promise<boolean> {
    const credentials = await auth.getOwnServiceCredentials();
    let found;
    try {
      found = await catalog.getEntityByRef(entityRef, { credentials });
    } catch (error) {
      logger.error(`Could not look for ${name} in the catalog: ${error}`);
      throw new ServiceUnavailableError(
        'Could not ask the catalog which names are free. Try again later.',
      );
    }
    return Boolean(found) || (await entities.has(name, type));
  }

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const name = toEntityName(
      entity.title,
      attempt > 1 ? randomBytes(4).toString('hex') : undefined,
      type,
    );
    const entityRef = stringifyEntityRef({ kind, name });
    if (await isTaken(name, entityRef)) {
      continue;
    }
    const text = entityToYaml({
      apiVersion: MEDIA_ASSET_API_VERSION,
      kind,
      metadata: { name, ...entity.metadata },
      spec: { ...entity.spec },
    });
    try {
      await entities.write(name, text, null, type);
    } catch (error) {
      if ((error as Error).name === 'ConflictError') {
        continue; // Someone else took it just now.
      }
      throw error;
    }
    return { entityRef, source: entities.describe(name, type) };
  }
  throw new ConflictError(
    `Could not find a free name for the ${type}. Try again`,
  );
}

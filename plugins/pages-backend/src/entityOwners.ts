import {
  AuthService,
  LoggerService,
  SchedulerServiceTaskScheduleDefinition,
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
} from '@backstage/backend-plugin-api';
import { Entity, RELATION_OWNED_BY } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { PagesStore } from './database/PagesStore';

const SCHEDULE_CONFIG_KEY = 'pages.entityOwners.schedule';

/** How many entities to read from the catalog at once. */
const CATALOG_BATCH_SIZE = 100;

/** The default schedule for refreshing entity owners. */
export const DEFAULT_ENTITY_OWNERS_SCHEDULE: SchedulerServiceTaskScheduleDefinition =
  {
    frequency: { minutes: 30 },
    timeout: { minutes: 10 },
    initialDelay: { minutes: 1 },
  };

/** Reads `pages.entityOwners.schedule`, or returns the default. */
export function readEntityOwnersSchedule(
  config: Config,
): SchedulerServiceTaskScheduleDefinition {
  const scheduleConfig = config.getOptionalConfig(SCHEDULE_CONFIG_KEY);
  if (!scheduleConfig) {
    return DEFAULT_ENTITY_OWNERS_SCHEDULE;
  }
  try {
    return readSchedulerServiceTaskScheduleDefinitionFromConfig(scheduleConfig);
  } catch (error) {
    throw new InputError(
      `Invalid schedule at ${SCHEDULE_CONFIG_KEY}: ${error}`,
    );
  }
}

/** The refs of an entity's owners, from its `ownedBy` relations. */
export function ownersOfEntity(entity: Entity): string[] {
  const owners = (entity.relations ?? [])
    .filter(relation => relation.type === RELATION_OWNED_BY)
    .map(relation => relation.targetRef.toLowerCase());
  return [...new Set(owners)].sort();
}

/**
 * Reads catalog entity owners and keeps the store's denormalised copy of
 * them up to date.
 */
export class EntityOwners {
  constructor(
    private readonly options: {
      store: PagesStore;
      catalog: CatalogService;
      auth: AuthService;
      logger: LoggerService;
    },
  ) {}

  /** The owners of an entity, or undefined if it is not in the catalog. */
  async lookup(entityRef: string): Promise<string[] | undefined> {
    const { catalog, auth } = this.options;
    const entity = await catalog.getEntityByRef(entityRef, {
      credentials: await auth.getOwnServiceCredentials(),
    });
    return entity ? ownersOfEntity(entity) : undefined;
  }

  /**
   * Refreshes the owners of every page attached to an entity. Pages whose
   * entity is no longer in the catalog lose their entity owners.
   */
  async refreshAll(): Promise<void> {
    const { store, catalog, auth, logger } = this.options;
    const pages = await store.listEntityPages();
    const byEntity = new Map<string, string[]>();
    for (const { pageId, entityRef } of pages) {
      byEntity.set(entityRef, [...(byEntity.get(entityRef) ?? []), pageId]);
    }

    const entityRefs = [...byEntity.keys()];
    const credentials = await auth.getOwnServiceCredentials();
    let missing = 0;
    for (let i = 0; i < entityRefs.length; i += CATALOG_BATCH_SIZE) {
      const batch = entityRefs.slice(i, i + CATALOG_BATCH_SIZE);
      const { items } = await catalog.getEntitiesByRefs(
        { entityRefs: batch, fields: ['kind', 'metadata', 'relations'] },
        { credentials },
      );
      for (let j = 0; j < batch.length; j++) {
        const entity = items[j];
        if (!entity) {
          missing++;
        }
        const owners = entity ? ownersOfEntity(entity) : [];
        for (const pageId of byEntity.get(batch[j])!) {
          try {
            await store.setEntityOwnerRefs(pageId, owners);
          } catch (error) {
            // The page was deleted since it was listed.
            if (!(error instanceof NotFoundError)) {
              throw error;
            }
          }
        }
      }
    }
    const note =
      missing > 0 ? `; ${missing} entities were not in the catalog` : '';
    logger.info(
      `Refreshed entity owners of ${pages.length} pages on ${entityRefs.length} entities${note}`,
    );
  }
}

import {
  AuthService,
  LoggerService,
  SchedulerServiceTaskScheduleDefinition,
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
} from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import { Config, readDurationFromConfig } from '@backstage/config';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { durationToMilliseconds } from '@backstage/types';
import { SECURITY_ENTITY_KINDS } from '@beverts312/backstage-plugin-security-common';
import { EntityStore } from '../database/EntityStore';
import { ENTITY_FIELDS, applicationMembers, ownersOf, refOf } from './entities';

const SCHEDULE_KEY = 'security.catalog.schedule';
const DELETE_AFTER_KEY = 'security.catalog.deleteRemovedAfter';

/** The settings for the copy of the catalog. */
export interface CatalogSyncConfig {
  schedule: SchedulerServiceTaskScheduleDefinition;
  /** How long to keep what is recorded about an entity that is gone. */
  deleteRemovedAfterMs: number;
}

/** Reads `security.catalog`. */
export function readCatalogSyncConfig(config: Config): CatalogSyncConfig {
  return {
    schedule: config.has(SCHEDULE_KEY)
      ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
          config.getConfig(SCHEDULE_KEY),
        )
      : {
          frequency: { minutes: 30 },
          timeout: { minutes: 10 },
          initialDelay: { minutes: 1 },
        },
    deleteRemovedAfterMs: durationToMilliseconds(
      config.has(DELETE_AFTER_KEY)
        ? readDurationFromConfig(config, { key: DELETE_AFTER_KEY })
        : { days: 30 },
    ),
  };
}

/** Keeps the database's copy of the catalog's entities up to date. */
export class CatalogSync {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      entities: EntityStore;
      logger: LoggerService;
      deleteRemovedAfterMs: number;
    },
  ) {}

  /**
   * Copies every entity, with its owners and applications. If the catalog can't
   * be read to the end, this fails and changes nothing.
   */
  async refresh(): Promise<void> {
    const { auth, catalog, entities, logger, deleteRemovedAfterMs } =
      this.options;
    const startedAt = new Date();
    const found = new Map<string, Entity>();
    for await (const page of catalog.streamEntities(
      { filter: { kind: [...SECURITY_ENTITY_KINDS] }, fields: ENTITY_FIELDS },
      { credentials: await auth.getOwnServiceCredentials() },
    )) {
      page.forEach(entity => found.set(refOf(entity), entity));
    }

    const all = [...found.values()];
    const { added, removed } = await entities.applySnapshot({
      startedAt,
      entities: all.map(entity => ({
        entityRef: refOf(entity),
        ownerRefs: ownersOf(entity),
      })),
      members: applicationMembers(all),
    });
    const deleted = await entities.deleteRemovedBefore(
      new Date(startedAt.getTime() - deleteRemovedAfterMs),
    );
    logger.info(
      `Copied ${all.length} entities from the catalog: ${added} new, ${removed} gone, ${deleted} deleted`,
    );
  }
}

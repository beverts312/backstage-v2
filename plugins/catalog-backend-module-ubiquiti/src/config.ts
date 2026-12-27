import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** Reads `ubiquiti.catalog`. */
export function readUbiquitiCatalogConfig(config: Config): {
  owner: string;
  schedule: SchedulerServiceTaskScheduleDefinition;
  associationsSchedule: SchedulerServiceTaskScheduleDefinition;
} {
  const catalog = config.getOptionalConfig('ubiquiti.catalog');
  const ref = catalog?.getOptionalString('owner') ?? 'unknown';
  let owner: string;
  try {
    owner = stringifyEntityRef(parseEntityRef(ref, { defaultKind: 'Group' }));
  } catch {
    throw new InputError(
      `Invalid config at ubiquiti.catalog.owner: '${ref}' is not an entity ref`,
    );
  }
  const readSchedule = (
    key: string,
    minutes: number,
  ): SchedulerServiceTaskScheduleDefinition => ({
    ...(catalog?.has(key)
      ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
          catalog.getConfig(key),
        )
      : { frequency: { minutes }, timeout: { minutes: 2 } }),
    // The provider remembers what it read last. With several backends, each
    // has to do its own reading to have something recent to remember.
    scope: 'local',
  });
  return {
    owner,
    schedule: readSchedule('schedule', 30),
    associationsSchedule: readSchedule('associationsSchedule', 5),
  };
}

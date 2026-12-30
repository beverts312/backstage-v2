import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

const DEFAULT_SCHEDULE: SchedulerServiceTaskScheduleDefinition = {
  frequency: { minutes: 10 },
  timeout: { minutes: 1 },
};

/** Reads `ring.catalog`. */
export function readRingCatalogConfig(config: Config): {
  owner: string;
  schedule: SchedulerServiceTaskScheduleDefinition;
} {
  const catalog = config.getOptionalConfig('ring.catalog');
  const ref = catalog?.getOptionalString('owner') ?? 'unknown';
  let owner: string;
  try {
    owner = stringifyEntityRef(parseEntityRef(ref, { defaultKind: 'Group' }));
  } catch {
    throw new InputError(
      `Invalid config at ring.catalog.owner: '${ref}' is not an entity ref`,
    );
  }
  return {
    owner,
    schedule: catalog?.has('schedule')
      ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
          catalog.getConfig('schedule'),
        )
      : DEFAULT_SCHEDULE,
  };
}

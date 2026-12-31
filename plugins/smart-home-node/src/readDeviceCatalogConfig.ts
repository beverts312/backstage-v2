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

/** How a vendor's devices are added to the catalog. @public */
export interface DeviceCatalogConfig {
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  schedule: SchedulerServiceTaskScheduleDefinition;
}

/**
 * Reads the `owner` and `schedule` of a vendor's entities. By default, the owner is
 * `unknown`, and they are updated every 10 minutes.
 *
 * @param key - Where they are in the config, such as `ring.catalog`.
 * @public
 */
export function readDeviceCatalogConfig(
  config: Config,
  key: string,
): DeviceCatalogConfig {
  const catalog = config.getOptionalConfig(key);
  const ref = catalog?.getOptionalString('owner') ?? 'unknown';
  let owner: string;
  try {
    owner = stringifyEntityRef(parseEntityRef(ref, { defaultKind: 'Group' }));
  } catch {
    throw new InputError(
      `Invalid config at ${key}.owner: '${ref}' is not an entity ref`,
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

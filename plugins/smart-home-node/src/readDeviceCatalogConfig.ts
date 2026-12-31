import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { HumanDuration } from '@backstage/types';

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
 * `unknown`, and they are updated every 10 minutes, or by `defaultFrequency`.
 *
 * @param key - Where they are in the config, such as `ring.catalog`.
 * @param options - `defaultFrequency` is for a vendor that can't be asked that often.
 * @public
 */
export function readDeviceCatalogConfig(
  config: Config,
  key: string,
  options: { defaultFrequency?: HumanDuration } = {},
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
      : {
          ...DEFAULT_SCHEDULE,
          ...(options.defaultFrequency && {
            frequency: options.defaultFrequency,
          }),
        },
  };
}

import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** A kind of entity that a provider may supply. @public */
export interface AllowedEntity {
  kind: string;
  /** Only entities with this `spec.type`. */
  type?: string;
}

/** One entry of `catalog.providers.gcs`. @public */
export interface GcsProviderConfig {
  id: string;
  bucket: string;
  /** A glob, relative to the bucket's prefix. */
  pattern: string;
  allow: AllowedEntity[];
  schedule: SchedulerServiceTaskScheduleDefinition;
}

const DEFAULT_PATTERN = '**/*.{yaml,yml}';
const DEFAULT_ALLOW = ['Component', 'System', 'API', 'Resource'];
const DEFAULT_SCHEDULE: SchedulerServiceTaskScheduleDefinition = {
  frequency: { minutes: 10 },
  timeout: { minutes: 3 },
};

function readPattern(config: Config, path: string): string {
  const pattern = (
    config.getOptionalString('pattern') ?? DEFAULT_PATTERN
  ).replace(/^\//, '');
  if (pattern.includes('\\')) {
    throw new InputError(
      `Invalid config at ${path}.pattern: '${pattern}' has a backslash`,
    );
  }
  if (pattern.split('/').some(s => s === '' || s === '.' || s === '..')) {
    throw new InputError(
      `Invalid config at ${path}.pattern: '${pattern}' has an empty, '.' or '..' segment`,
    );
  }
  return pattern;
}

function readAllow(config: Config, path: string): AllowedEntity[] {
  const value = config.getOptional('allow') ?? DEFAULT_ALLOW;
  if (!Array.isArray(value) || value.length === 0) {
    throw new InputError(
      `Invalid config at ${path}.allow: it must be a list with at least one kind`,
    );
  }
  return value.map((item, index) => {
    const at = `${path}.allow[${index}]`;
    const entry = (typeof item === 'string' ? { kind: item } : item) as Record<
      string,
      unknown
    > | null;
    const kind = entry?.kind;
    const type = entry?.['spec.type'];
    if (typeof kind !== 'string' || !kind) {
      throw new InputError(`Invalid config at ${at}: it has no kind`);
    }
    // A mistyped `spec.type` would otherwise allow every type.
    const unknown = Object.keys(entry!).find(
      key => key !== 'kind' && key !== 'spec.type',
    );
    if (unknown) {
      throw new InputError(
        `Invalid config at ${at}: '${unknown}' is not one of kind, spec.type`,
      );
    }
    if (type !== undefined && (typeof type !== 'string' || !type)) {
      throw new InputError(
        `Invalid config at ${at}: spec.type must be a non-empty string`,
      );
    }
    if (kind.toLowerCase() === 'location') {
      throw new InputError(
        `Invalid config at ${at}: Location is not supported, as it could add entities from outside the bucket`,
      );
    }
    return { kind, ...(type ? { type: type as string } : {}) };
  });
}

/**
 * Reads and checks `catalog.providers.gcs`; a bad config stops the backend from
 * starting. `buckets` are the ones that the backend may use.
 */
export function readGcsProviderConfigs(
  config: Config,
  buckets: string[],
): GcsProviderConfig[] {
  const providers = config.getOptionalConfig('catalog.providers.gcs');
  return (providers?.keys() ?? []).map(id => {
    const path = `catalog.providers.gcs.${id}`;
    const provider = providers!.getConfig(id);
    const bucket = provider.getString('bucket');
    if (!buckets.includes(bucket)) {
      throw new InputError(
        `Invalid config at ${path}.bucket: '${bucket}' is not in gcs.buckets`,
      );
    }
    return {
      id,
      bucket,
      pattern: readPattern(provider, path),
      allow: readAllow(provider, path),
      schedule: provider.has('schedule')
        ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
            provider.getConfig('schedule'),
          )
        : DEFAULT_SCHEDULE,
    };
  });
}

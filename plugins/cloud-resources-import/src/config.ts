import { DEFAULT_NAMESPACE } from '@backstage/catalog-model';
import { z } from 'zod';

const text = z.string().trim().min(1);

const tagMappingSchema = z.object({
  /** The tag or label to read. */
  tag: text,
  /** Put in front of the value, e.g. `group:default/`. */
  prefix: z.string().optional(),
  /** Replace values, e.g. `{ prod: production }`. Applied before `prefix`. */
  values: z.record(z.string(), text).optional(),
});

const excludeSchema = z
  .object({
    /** Every listed tag must have this value. `*` matches any value. */
    tags: z.record(z.string(), z.string()).optional(),
    /** Glob on the vendor name, `*` and `?`. */
    name: text.optional(),
    type: text.optional(),
    /** Glob on the vendor id. */
    externalId: text.optional(),
  })
  .refine(rule => Object.values(rule).some(v => v !== undefined), {
    message:
      'An exclude rule needs at least one of tags, name, type or externalId',
  });

/**
 * One source to import from. `vendor` picks the provider. Everything other
 * than the fields below is for the provider to read and check.
 *
 * @public
 */
export const sourceConfigSchema = z.looseObject({
  vendor: text,
  /** Restrict to these types. Also turns on the provider's opt-in types. */
  types: z.array(text).min(1).optional(),
  exclude: z.array(excludeSchema).optional(),
});

/**
 * The importer config: the CLI reads it from `cloud-import.yaml`, the backend
 * plugin from app-config.
 *
 * @public
 */
export const importConfigSchema = z.object({
  /** Names the config. Goes in the `source` annotation and the PR branch. */
  name: z
    .string()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Use lower-case letters, digits and single dashes',
    ),
  repo: z.object({
    owner: text,
    name: text,
    branch: text.default('main'),
    /** The folder the entity files live under. */
    path: z
      .string()
      .default('cloud-resources')
      .transform(path => path.replace(/^\/+|\/+$/g, '')),
  }),
  defaults: z.object({
    /** Owner of resources that no tag mapping gives an owner. */
    owner: text,
    namespace: text.default(DEFAULT_NAMESPACE),
    lifecycle: text.optional(),
  }),
  /** Tags that set fields people own. Applied only when a file is created. */
  mapping: z
    .object({
      owner: tagMappingSchema.optional(),
      system: tagMappingSchema.optional(),
      environment: tagMappingSchema.optional(),
      lifecycle: tagMappingSchema.optional(),
    })
    .default({}),
  /** Applied to every source, on top of each source's own excludes. */
  exclude: z.array(excludeSchema).default([]),
  deletion: z
    .object({
      /**
       * A run that would delete more than this share of a source's files
       * stops, unless mass deletes are allowed for that run.
       */
      maxDeletePercent: z.number().min(0).max(100).default(25),
    })
    .default({ maxDeletePercent: 25 }),
  sources: z.array(sourceConfigSchema).min(1),
});

/**
 * A parsed importer config, with defaults filled in.
 *
 * @public
 */
export type ImportConfig = z.output<typeof importConfigSchema>;

/**
 * One source of a parsed importer config.
 *
 * @public
 */
export type SourceConfig = z.output<typeof sourceConfigSchema>;

/**
 * A tag mapping rule.
 *
 * @public
 */
export type TagMapping = z.output<typeof tagMappingSchema>;

/**
 * An exclude rule.
 *
 * @public
 */
export type ExcludeRule = z.output<typeof excludeSchema>;

/**
 * The config is not valid. The message lists every problem with its path.
 *
 * @public
 */
export class ImportConfigError extends Error {
  readonly issues: z.core.$ZodIssue[];

  constructor(issues: z.core.$ZodIssue[]) {
    super(
      `Invalid cloud resources import config:\n${issues
        .map(
          issue => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
        )
        .join('\n')}`,
    );
    this.name = 'ImportConfigError';
    this.issues = issues;
  }
}

/**
 * Check a config, e.g. a parsed `cloud-import.yaml`, and fill in defaults.
 * Throws an {@link ImportConfigError} that lists every problem.
 *
 * @public
 */
export function parseImportConfig(raw: unknown): ImportConfig {
  const result = importConfigSchema.safeParse(raw);
  if (!result.success) {
    throw new ImportConfigError(result.error.issues);
  }
  return result.data;
}

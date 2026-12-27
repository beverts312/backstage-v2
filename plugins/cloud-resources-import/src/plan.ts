import { isDeepStrictEqual } from 'node:util';
import { Document } from 'yaml';
import { ImportConfig } from './config';
import { DiscoveryResult } from './discovery';
import { linkDnsRecords } from './dnsLinks';
import { ImportedEntity, UnresolvedReference, buildEntity } from './entity';
import { ownedFieldDefaults } from './filters';
import { MappingRegistry } from './mappings';
import { allocateEntityNames, resourceKey, slugify } from './naming';
import { ExistingEntity, RepoFile, indexRepo } from './repo';
import { DiscoveredResource } from './types';

/**
 * One managed field that changes.
 *
 * @public
 */
export interface FieldChange {
  field: string;
  /** Absent when the field is added. */
  before?: unknown;
  /** Absent when the field is removed. */
  after?: unknown;
}

interface ChangeBase {
  path: string;
  key: string;
  name: string;
  vendor: string;
  type: string;
}

/**
 * A file the plan creates, updates or deletes.
 *
 * @public
 */
export type PlannedChange =
  | (ChangeBase & {
      action: 'create';
      content: string;
      unresolved: UnresolvedReference[];
    })
  | (ChangeBase & {
      action: 'update';
      content: string;
      fields: FieldChange[];
      /** Set when `spec.type` changes, e.g. `function` to `container-service`. */
      previousType?: string;
      unresolved: UnresolvedReference[];
    })
  | (ChangeBase & { action: 'delete' });

/**
 * A discovered resource or repo file the plan leaves alone, and why.
 *
 * @public
 */
export interface SkippedItem {
  key: string;
  path?: string;
  reason: string;
}

/**
 * What an import run would change in the entity repo. JSON-serializable.
 *
 * @public
 */
export interface ImportPlan {
  configName: string;
  /** Sorted by path. */
  changes: PlannedChange[];
  /** Scopes that failed. Nothing of their vendor is deleted. */
  failedScopes: { vendor: string; scope: string; error: string }[];
  /** Managed files kept although their resource wasn't found, and why. */
  keptFiles: SkippedItem[];
  skipped: SkippedItem[];
  warnings: string[];
}

/**
 * Options for {@link planImport}.
 *
 * @public
 */
export interface PlanImportOptions {
  config: ImportConfig;
  discovery: DiscoveryResult;
  /** The files under `config.repo.path`, with paths from the repo root. */
  files: RepoFile[];
  /** Skip the `deletion.maxDeletePercent` check. */
  allowMassDelete?: boolean;
}

/**
 * A plan would delete more than `deletion.maxDeletePercent` of a vendor's
 * files.
 *
 * @public
 */
export class MassDeletionError extends Error {
  constructor(
    readonly vendor: string,
    readonly deletes: number,
    readonly total: number,
    readonly maxPercent: number,
  ) {
    super(
      `The import would delete ${deletes} of ${total} ${vendor} files (${Math.round(
        (deletes / total) * 100,
      )}%), more than the ${maxPercent}% allowed by deletion.maxDeletePercent. If that's expected, run again and allow mass deletes.`,
    );
    this.name = 'MassDeletionError';
  }
}

/** The YAML output options: no line folding, so long values stay put. */
const TO_STRING = { lineWidth: 0 } as const;

/**
 * The path of a new file: `<path>/<vendor>/<account>/<type>/<name>.yaml`.
 *
 * @public
 */
export function entityFilePath(
  root: string,
  resource: DiscoveredResource,
  name: string,
): string {
  const account =
    slugify(
      resource.accountAlias ??
        (resource.type === 'account' ? resource.name : ''),
    ) || '_global';
  return [
    root,
    slugify(resource.vendor),
    account,
    resource.type,
    `${name}.yaml`,
  ]
    .filter(Boolean)
    .join('/');
}

function plain(value: unknown): unknown {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/**
 * Set or remove the managed fields of an existing file, leaving every other
 * key, the key order and the comments as they are.
 */
function mergeManagedFields(
  existing: ExistingEntity,
  built: ImportedEntity,
  registry: MappingRegistry,
): { doc: Document; fields: FieldChange[]; previousType?: string } {
  const doc = existing.doc.clone();
  const spec = (built.entity.spec ?? {}) as Record<string, unknown>;
  const newType = String(spec.type);
  const oldType = existing.type;
  const typeChanges = oldType !== undefined && oldType !== newType;

  const owned = new Set(built.managedFields);
  if (typeChanges) {
    // Drop what the old type's mapping wrote, e.g. a `runtime` that
    // doesn't apply any more.
    for (const field of registry.managedFields(existing.vendor!, oldType!) ??
      []) {
      owned.add(field);
    }
  }
  for (const field of existing.unmanagedFields) {
    owned.delete(field);
  }

  const current = ((existing.doc.toJS() as any)?.spec ?? {}) as Record<
    string,
    unknown
  >;
  const fields: FieldChange[] = [];
  for (const field of owned) {
    const before = plain(current[field]);
    const after = plain(spec[field]);
    if (isDeepStrictEqual(before, after)) {
      continue;
    }
    if (after === undefined) {
      doc.deleteIn(['spec', field]);
      fields.push({ field, before });
    } else {
      doc.setIn(['spec', field], doc.createNode(after));
      fields.push(
        before === undefined ? { field, after } : { field, before, after },
      );
    }
  }
  return {
    doc,
    fields,
    previousType: typeChanges && owned.has('type') ? oldType : undefined,
  };
}

/** Why the importer must leave an existing file alone, if it must. */
function whyNotUpdated(entity: ExistingEntity): string | undefined {
  if (!entity.managed) {
    return 'the file was not created by this import config';
  }
  if (entity.ignored) {
    return 'the file is marked import: ignore';
  }
  if (!entity.alone) {
    return 'the file holds more than one entity';
  }
  return undefined;
}

/**
 * Work out what to change in the entity repo, from what a run discovered and
 * the files already there.
 *
 * - A new resource gets a new file, with the owner and other fields people
 *   own taken from tags and the config defaults.
 * - A file this config created gets its managed fields updated in place,
 *   with comments and every other field kept. Its name and path never change.
 * - A file this config created whose resource wasn't found is deleted,
 *   unless its vendor had a failed scope, its type wasn't discovered, or it
 *   is marked `import: ignore`.
 * - Files written by hand or by another config are never changed.
 *
 * @throws MassDeletionError when too many of a vendor's files would go
 * @public
 */
export function planImport(options: PlanImportOptions): ImportPlan {
  const { config, discovery, files, allowMassDelete } = options;
  const { registry } = discovery;
  const index = indexRepo(files, config.name);
  const warnings = index.duplicates.map(
    d =>
      `${d.key} is in more than one file (${d.paths.join(', ')}). Only ${
        d.paths[0]
      } is used.`,
  );

  // Reserve every entity name in the repo, not only cloud resources.
  const existingNames = new Map<string, string>();
  for (const entity of index.entities) {
    existingNames.set(
      entity.key ?? `#${entity.path}#${entity.name}`,
      entity.name,
    );
  }
  for (const [key, entity] of index.byKey) {
    existingNames.set(key, entity.name);
  }
  const names = allocateEntityNames(discovery.resources, existingNames);

  const changes: PlannedChange[] = [];
  const skipped: SkippedItem[] = [];
  const seen = new Set<string>();
  const resources = linkDnsRecords(
    discovery.resources,
    index.byKey.values(),
  ).sort((a, b) => {
    const ka = resourceKey(a.vendor, a.externalId);
    const kb = resourceKey(b.vendor, b.externalId);
    return ka < kb ? -1 : Number(ka > kb);
  });

  for (const resource of resources) {
    const key = resourceKey(resource.vendor, resource.externalId);
    seen.add(key);
    const existing = index.byKey.get(key);
    const built = buildEntity(resource, {
      names,
      registry,
      namespace: config.defaults.namespace,
      configName: config.name,
      owned: ownedFieldDefaults(resource, config),
    });
    const base = {
      key,
      name: built.entity.metadata.name,
      vendor: resource.vendor,
      type: resource.type,
    };

    if (!existing) {
      const path = entityFilePath(config.repo.path, resource, base.name);
      if (index.paths.has(path)) {
        skipped.push({
          key,
          path,
          reason: 'another file already has this path',
        });
        continue;
      }
      changes.push({
        ...base,
        action: 'create',
        path,
        content: new Document(built.entity).toString(TO_STRING),
        unresolved: built.unresolved,
      });
      continue;
    }

    const reason = whyNotUpdated(existing);
    if (reason) {
      skipped.push({ key, path: existing.path, reason });
      continue;
    }

    const merged = mergeManagedFields(existing, built, registry);
    if (merged.fields.length) {
      changes.push({
        ...base,
        name: existing.name,
        action: 'update',
        path: existing.path,
        content: merged.doc.toString(TO_STRING),
        fields: merged.fields,
        ...(merged.previousType ? { previousType: merged.previousType } : {}),
        unresolved: built.unresolved,
      });
    }
  }

  // Deletions, per vendor.
  const keptFiles: SkippedItem[] = [];
  const failedVendors = new Set<string>();
  const typesByVendor = new Map<string, Set<string>>();
  for (const result of discovery.sources) {
    const vendor = result.source.vendor.toLowerCase();
    if (result.failures.length) failedVendors.add(vendor);
    const types = typesByVendor.get(vendor) ?? new Set<string>();
    result.types.forEach(type => types.add(type));
    typesByVendor.set(vendor, types);
  }

  const deletesByVendor = new Map<string, PlannedChange[]>();
  const totalByVendor = new Map<string, number>();
  for (const entity of index.byKey.values()) {
    if (!entity.managed || !entity.vendor) continue;
    const vendor = entity.vendor;
    const types = typesByVendor.get(vendor);
    if (!types || !entity.type || !types.has(entity.type)) continue;
    totalByVendor.set(vendor, (totalByVendor.get(vendor) ?? 0) + 1);
    if (seen.has(entity.key!)) continue;

    const keep =
      whyNotUpdated(entity) ??
      (failedVendors.has(vendor)
        ? `a ${vendor} scope failed, so nothing of ${vendor} is deleted`
        : undefined);
    if (keep) {
      keptFiles.push({ key: entity.key!, path: entity.path, reason: keep });
      continue;
    }
    const list = deletesByVendor.get(vendor) ?? [];
    list.push({
      action: 'delete',
      path: entity.path,
      key: entity.key!,
      name: entity.name,
      vendor,
      type: entity.type,
    });
    deletesByVendor.set(vendor, list);
  }

  const maxPercent = config.deletion.maxDeletePercent;
  for (const [vendor, deletes] of deletesByVendor) {
    const total = totalByVendor.get(vendor) ?? deletes.length;
    if (!allowMassDelete && (deletes.length / total) * 100 > maxPercent) {
      throw new MassDeletionError(vendor, deletes.length, total, maxPercent);
    }
    changes.push(...deletes);
  }

  changes.sort((a, b) => (a.path < b.path ? -1 : Number(a.path > b.path)));
  return {
    configName: config.name,
    changes,
    failedScopes: discovery.sources.flatMap(result =>
      result.failures.map(failure => ({
        vendor: result.source.vendor,
        scope: failure.scope.description ?? failure.scope.id,
        error: failure.error.message,
      })),
    ),
    keptFiles,
    skipped,
    warnings,
  };
}

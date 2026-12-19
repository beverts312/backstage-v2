import { Entity } from '@backstage/catalog-model';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';
import { OwnedFieldDefaults } from './filters';
import { MappingRegistry } from './mappings';
import { resourceKey } from './naming';
import { DiscoveredResource, ExternalRef } from './types';

/**
 * Annotations the importer reads and writes.
 *
 * @public
 */
export const IMPORT_ANNOTATIONS = {
  /** `importer` on files the importer created. Only these are ever deleted. */
  managedBy: 'cloud-resources.beverts312.io/managed-by',
  /** The `name` of the config that imported the file. */
  source: 'cloud-resources.beverts312.io/source',
  /** `ignore` freezes a file: it is never updated or deleted. */
  import: 'cloud-resources.beverts312.io/import',
  /** Comma-separated managed fields that a person has taken over. */
  unmanagedFields: 'cloud-resources.beverts312.io/unmanaged-fields',
} as const;

/**
 * The value of the `managed-by` annotation.
 *
 * @public
 */
export const MANAGED_BY_IMPORTER = 'importer';

/**
 * A reference that points at a resource the run didn't find and the repo
 * doesn't have. The field is left out of the entity.
 *
 * @public
 */
export interface UnresolvedReference {
  field: string;
  ref: ExternalRef;
}

/**
 * An entity built from a discovered resource.
 *
 * @public
 */
export interface ImportedEntity {
  entity: Entity;
  /** The spec fields the importer owns on this entity. */
  managedFields: string[];
  unresolved: UnresolvedReference[];
}

/**
 * What {@link buildEntity} needs besides the resource.
 *
 * @public
 */
export interface BuildEntityOptions {
  /** Entity names by resource key, from `allocateEntityNames`. */
  names: ReadonlyMap<string, string>;
  registry: MappingRegistry;
  namespace: string;
  /** The config's `name`, for the `source` annotation. */
  configName: string;
  /** From `ownedFieldDefaults`. Written only to new files. */
  owned: OwnedFieldDefaults;
}

/**
 * A provider returned a resource that its mapping doesn't allow, or that the
 * cloud-resources schema rejects. This is a bug in the provider.
 *
 * @public
 */
export class MappingError extends Error {
  constructor(resource: DiscoveredResource, message: string) {
    super(
      `${resource.vendor} ${resource.type} ${resource.externalId}: ${message}`,
    );
    this.name = 'MappingError';
  }
}

/**
 * Build the entity for a new file: the importer's fields, the owned fields
 * from tags and defaults, and the importer's annotations. References are
 * resolved to entity names; ones that can't be are left out and reported.
 *
 * @public
 */
export function buildEntity(
  resource: DiscoveredResource,
  options: BuildEntityOptions,
): ImportedEntity {
  const { names, registry, namespace, configName, owned } = options;
  const managedFields = registry.managedFields(resource.vendor, resource.type);
  if (!managedFields) {
    throw new MappingError(
      resource,
      'no provider has a mapping for this vendor and type',
    );
  }
  const allowed = new Set(managedFields);

  const name = names.get(resourceKey(resource.vendor, resource.externalId));
  if (!name) {
    throw new MappingError(resource, 'the resource has no entity name');
  }

  const unresolved: UnresolvedReference[] = [];
  const resolve = (field: string, ref: ExternalRef): string | undefined => {
    const target = names.get(
      resourceKey(ref.vendor ?? resource.vendor, ref.externalId),
    );
    if (!target) {
      unresolved.push({ field, ref });
    }
    return target;
  };

  const managed: Record<string, unknown> = {
    type: resource.type,
    vendor: resource.vendor,
    externalId: resource.externalId,
  };
  if (resource.account) {
    const account = resolve('account', resource.account);
    if (account) managed.account = account;
  }
  if (resource.region) {
    managed.region = resource.region;
  }
  for (const [field, value] of Object.entries(resource.spec ?? {})) {
    if (value !== undefined) managed[field] = value;
  }
  for (const [field, value] of Object.entries(resource.references ?? {})) {
    if (Array.isArray(value)) {
      const targets = value
        .map(ref => resolve(field, ref))
        .filter((t): t is string => Boolean(t));
      if (targets.length) managed[field] = [...new Set(targets)].sort();
    } else {
      const target = resolve(field, value);
      if (target) managed[field] = target;
    }
  }

  const undeclared = Object.keys(managed).filter(field => !allowed.has(field));
  if (undeclared.length) {
    throw new MappingError(
      resource,
      `fields not in the mapping's managedFields: ${undeclared.join(', ')}`,
    );
  }

  const { owner, system, environment, lifecycle } = owned;
  const entity: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name,
      ...(namespace !== 'default' ? { namespace } : {}),
      annotations: {
        [IMPORT_ANNOTATIONS.managedBy]: MANAGED_BY_IMPORTER,
        [IMPORT_ANNOTATIONS.source]: configName,
      },
    },
    spec: {
      type: resource.type,
      owner,
      ...(lifecycle ? { lifecycle } : {}),
      ...(system ? { system } : {}),
      ...(environment && !allowed.has('environment') ? { environment } : {}),
      ...managed,
    },
  };

  const parsed = getCloudResourceSpec(entity);
  if (parsed && !parsed.success) {
    throw new MappingError(
      resource,
      `the entity doesn't match the ${
        resource.type
      } schema: ${parsed.error.issues
        .map(issue => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`,
    );
  }

  return { entity, managedFields, unresolved };
}

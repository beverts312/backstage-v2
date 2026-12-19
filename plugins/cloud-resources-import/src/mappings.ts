import {
  CloudResourceType,
  isCloudResourceType,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { SourceConfig } from './config';
import { ImportLogger, ResourceMapping } from './types';

/**
 * The spec fields every imported resource has, which the importer always
 * owns.
 *
 * @public
 */
export const CORE_MANAGED_FIELDS = [
  'type',
  'vendor',
  'externalId',
  'account',
  'region',
] as const;

/**
 * The mappings of every installed provider, by vendor and type.
 *
 * @public
 */
export interface MappingRegistry {
  /** The mapping of a vendor's type, if a provider has one. */
  get(vendor: string, type: string): ResourceMapping | undefined;
  /**
   * Every spec field the importer owns for a vendor's type: the core fields
   * plus the mapping's. Undefined when there is no mapping.
   */
  managedFields(vendor: string, type: string): string[] | undefined;
  /**
   * The types to discover for a source: the source's `types`, or else every
   * type that isn't opt-in.
   */
  typesFor(source: SourceConfig): CloudResourceType[];
}

const keyOf = (vendor: string, type: string) =>
  `${vendor.toLowerCase()}/${type}`;

/**
 * Build the registry. Mappings for types that the installed
 * `cloud-resources-common` doesn't know are skipped with a warning, so a
 * provider can ship mappings for new types before every install upgrades.
 *
 * @public
 */
export function createMappingRegistry(
  mappings: Iterable<ResourceMapping>,
  logger?: ImportLogger,
): MappingRegistry {
  const byKey = new Map<string, ResourceMapping>();
  for (const mapping of mappings) {
    if (!isCloudResourceType(mapping.type)) {
      logger?.warn(
        `Skipping ${mapping.vendor} ${mapping.type}: the installed cloud-resources-common has no "${mapping.type}" type. Upgrade it to import this type.`,
      );
      continue;
    }
    const key = keyOf(mapping.vendor, mapping.type);
    if (byKey.has(key)) {
      throw new Error(
        `Two mappings for ${mapping.vendor} ${mapping.type}. Each vendor and type needs exactly one.`,
      );
    }
    byKey.set(key, mapping);
  }

  return {
    get: (vendor, type) => byKey.get(keyOf(vendor, type)),
    managedFields(vendor, type) {
      const mapping = byKey.get(keyOf(vendor, type));
      return mapping
        ? [...new Set([...CORE_MANAGED_FIELDS, ...mapping.managedFields])]
        : undefined;
    },
    typesFor(source) {
      const forVendor = [...byKey.values()].filter(
        m => m.vendor.toLowerCase() === source.vendor.toLowerCase(),
      );
      if (!source.types) {
        return forVendor.filter(m => !m.optIn).map(m => m.type);
      }
      const known = new Set(forVendor.map(m => m.type as string));
      for (const type of source.types) {
        if (!known.has(type)) {
          logger?.warn(
            `Source ${source.vendor} asks for "${type}", which no installed ${source.vendor} provider imports. Skipping it.`,
          );
        }
      }
      return source.types.filter(type =>
        known.has(type),
      ) as CloudResourceType[];
    },
  };
}

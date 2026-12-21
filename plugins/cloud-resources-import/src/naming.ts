import { createHash } from 'node:crypto';
import { DiscoveredResource } from './types';

/** The longest entity name the catalog accepts. */
export const MAX_NAME_LENGTH = 63;

const HASH_LENGTH = 6;

/**
 * The key that identifies a resource across runs: its vendor and vendor id.
 * Matching uses this, never the file name or entity name.
 *
 * @public
 */
export function resourceKey(vendor: string, externalId: string): string {
  return `${vendor.toLowerCase()}:${externalId}`;
}

/**
 * Turn any text into an entity name: lower case, `a-z`, `0-9` and single
 * dashes, starting and ending with a letter or digit.
 *
 * @public
 */
export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Locale-independent, so names don't depend on the machine. */
function compareCodePoints(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function shortHash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, HASH_LENGTH);
}

function withSuffix(base: string, suffix: string): string {
  const room = MAX_NAME_LENGTH - suffix.length - 1;
  const trimmed = base.slice(0, room).replace(/-+$/, '');
  return trimmed ? `${trimmed}-${suffix}` : suffix;
}

/**
 * The name a resource gets when nothing else has it: `<account>-<name>`, or
 * `<vendor>-<name>` for accounts. A name longer than the catalog allows is
 * cut and given a short hash of the vendor id, so it stays unique and stable.
 *
 * @public
 */
export function baseEntityName(resource: DiscoveredResource): string {
  const prefix =
    resource.type === 'account' ? resource.vendor : resource.accountAlias;
  const slug = slugify([prefix, resource.name].filter(Boolean).join('-'));
  const key = resourceKey(resource.vendor, resource.externalId);
  if (!slug) {
    return withSuffix(slugify(resource.vendor) || 'resource', shortHash(key));
  }
  if (slug.length > MAX_NAME_LENGTH) {
    return withSuffix(slug, shortHash(key));
  }
  return slug;
}

/**
 * Give every resource an entity name.
 *
 * Names already in the repo are kept, keyed by {@link resourceKey}: a
 * resource is never renamed once its file exists. A new resource whose name
 * is taken gets its type added (`prod-orders-queue`), and if that is taken
 * too, a short hash of its vendor id. New resources are named in
 * order of their key, so the result does not depend on discovery order.
 *
 * @param resources - the resources found in this run
 * @param existing - names already in the repo, by resource key
 * @returns the name of each resource, by resource key
 * @public
 */
export function allocateEntityNames(
  resources: Iterable<DiscoveredResource>,
  existing: ReadonlyMap<string, string> = new Map(),
): Map<string, string> {
  const names = new Map(existing);
  const taken = new Set(existing.values());
  const fresh = [...resources]
    .map(resource => ({
      resource,
      key: resourceKey(resource.vendor, resource.externalId),
    }))
    .filter(({ key }) => !names.has(key))
    .sort((a, b) => compareCodePoints(a.key, b.key));

  for (const { resource, key } of fresh) {
    if (names.has(key)) {
      continue; // the same resource twice in one run
    }
    let name = baseEntityName(resource);
    if (taken.has(name)) {
      // Same-named resources of different types are common, e.g. an
      // `orders` database and an `orders` queue: try the type first.
      const typed = withSuffix(name, resource.type);
      name = typed;
      for (let i = 1; taken.has(name); i++) {
        name = withSuffix(typed, shortHash(i === 1 ? key : `${key}#${i}`));
      }
    }
    names.set(key, name);
    taken.add(name);
  }
  return names;
}

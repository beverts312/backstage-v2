import { ExcludeRule, ImportConfig, TagMapping } from './config';
import { DiscoveredResource } from './types';

function globToRegExp(glob: string): RegExp {
  const pattern = glob
    .split('')
    .map(char => {
      if (char === '*') return '.*';
      if (char === '?') return '.';
      return char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${pattern}$`, 'i');
}

function matchesRule(resource: DiscoveredResource, rule: ExcludeRule): boolean {
  if (rule.type !== undefined && rule.type !== resource.type) {
    return false;
  }
  if (rule.name !== undefined && !globToRegExp(rule.name).test(resource.name)) {
    return false;
  }
  if (
    rule.externalId !== undefined &&
    !globToRegExp(rule.externalId).test(resource.externalId)
  ) {
    return false;
  }
  if (rule.tags !== undefined) {
    const tags = resource.tags ?? {};
    for (const [tag, value] of Object.entries(rule.tags)) {
      if (!(tag in tags) || !globToRegExp(value).test(tags[tag])) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Whether any exclude rule matches the resource. Every field a rule sets must
 * match; `name`, `externalId` and tag values are globs with `*` and `?`.
 *
 * @public
 */
export function isExcluded(
  resource: DiscoveredResource,
  rules: readonly ExcludeRule[],
): boolean {
  return rules.some(rule => matchesRule(resource, rule));
}

function mapTag(
  tags: Record<string, string> | undefined,
  mapping: TagMapping | undefined,
): string | undefined {
  if (!mapping || !tags) {
    return undefined;
  }
  const raw = tags[mapping.tag]?.trim();
  if (!raw) {
    return undefined;
  }
  const value = mapping.values?.[raw] ?? raw;
  return `${mapping.prefix ?? ''}${value}`;
}

/**
 * The fields people own that a new resource starts with: from the tag
 * mapping, then the config's defaults. Used only when a file is created.
 *
 * @public
 */
export interface OwnedFieldDefaults {
  owner: string;
  system?: string;
  environment?: string;
  lifecycle?: string;
}

/**
 * Work out the owner, system, environment and lifecycle of a new resource
 * from its tags and the config.
 *
 * @public
 */
export function ownedFieldDefaults(
  resource: DiscoveredResource,
  config: Pick<ImportConfig, 'mapping' | 'defaults'>,
): OwnedFieldDefaults {
  const { mapping, defaults } = config;
  const result: OwnedFieldDefaults = {
    owner: mapTag(resource.tags, mapping.owner) ?? defaults.owner,
  };
  const system = mapTag(resource.tags, mapping.system);
  const environment = mapTag(resource.tags, mapping.environment);
  const lifecycle =
    mapTag(resource.tags, mapping.lifecycle) ?? defaults.lifecycle;
  if (system) result.system = system;
  if (environment) result.environment = environment;
  if (lifecycle) result.lifecycle = lifecycle;
  return result;
}

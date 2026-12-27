import { ExistingEntity } from './repo';
import { resourceKey } from './naming';
import { DiscoveredResource, ExternalRef } from './types';

/** Types with host names that say what they cover, not where they answer. */
const NOT_TARGETS = new Set([
  'account',
  'certificate',
  'dns-record',
  'dns-zone',
]);

/** Record types that send traffic to the host in their value. */
const ROUTING_TYPES = new Set(['A', 'AAAA', 'CNAME']);

const HOST_NAME = /^(?=.*[a-z])[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

/** The host name in a name, `host:port` or URL. Undefined for IP addresses. */
function hostName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const host = value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/[/:].*$/, '')
    .replace(/\.$/, '')
    // Route 53 adds this to aliases of load balancers.
    .replace(/^dualstack\./, '');
  return HOST_NAME.test(host) ? host : undefined;
}

function hostNames(spec: Record<string, unknown> | undefined): string[] {
  const { dnsName, endpoint, domains } = spec ?? {};
  return [dnsName, endpoint, ...(Array.isArray(domains) ? domains : [])]
    .map(hostName)
    .filter((host): host is string => Boolean(host));
}

/**
 * Add to each DNS record's `targets` the resources that answer at the host
 * names it points to: their `dnsName`, `endpoint` or `domains`. It looks at
 * what the run found and at the entities in the repo, so a record can point at
 * another vendor's resource. A host name that several resources have is left
 * out, as there's no telling which one is meant.
 *
 * @public
 */
export function linkDnsRecords(
  resources: Iterable<DiscoveredResource>,
  existing: Iterable<ExistingEntity> = [],
): DiscoveredResource[] {
  const all = [...resources];
  const isRouting = (r: DiscoveredResource) =>
    r.type === 'dns-record' && ROUTING_TYPES.has(String(r.spec?.recordType));
  if (!all.some(isRouting)) {
    return all;
  }

  const byHost = new Map<string, Map<string, Required<ExternalRef>>>();
  const known = new Set<string>();
  const add = (
    target: Required<ExternalRef>,
    type: string | undefined,
    spec: Record<string, unknown> | undefined,
  ) => {
    const key = resourceKey(target.vendor, target.externalId);
    if (known.has(key)) return; // what the run found wins over the repo
    known.add(key);
    if (!type || NOT_TARGETS.has(type)) return;
    for (const host of hostNames(spec)) {
      const targets = byHost.get(host) ?? new Map();
      byHost.set(host, targets.set(key, target));
    }
  };
  for (const { vendor, externalId, type, spec } of all) {
    add({ vendor, externalId }, type, spec);
  }
  for (const { vendor, type, doc } of existing) {
    const { spec } = doc.toJS() as { spec?: Record<string, unknown> };
    if (vendor && spec?.externalId !== undefined) {
      add({ vendor, externalId: String(spec.externalId).trim() }, type, spec);
    }
  }

  return all.map(resource => {
    if (!isRouting(resource)) return resource;
    const values = resource.spec?.values;
    const linked = (Array.isArray(values) ? values : []).flatMap(value => {
      const targets = byHost.get(hostName(value) ?? '');
      return targets?.size === 1 ? [...targets.values()] : [];
    });
    if (!linked.length) return resource;
    const own = resource.references?.targets ?? [];
    return {
      ...resource,
      references: {
        ...resource.references,
        targets: [...(Array.isArray(own) ? own : [own]), ...linked],
      },
    };
  });
}

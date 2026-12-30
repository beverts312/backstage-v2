import { Entity } from '@backstage/catalog-model';
import {
  CloudResourceType,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';

/** A spec field shown in the details card. */
export interface DetailField {
  key: string;
  label: string;
  /** Formats the value instead of {@link formatValue}. */
  format?: (value: unknown) => string | undefined;
}

/**
 * The fields the details card shows for each type. Reference fields are left
 * out: they appear as relations in the related resources card.
 */
export const DETAIL_FIELDS: Record<CloudResourceType, DetailField[]> = {
  account: [{ key: 'accountId', label: 'Account ID' }],
  network: [{ key: 'cidrBlocks', label: 'CIDR blocks' }],
  subnet: [
    { key: 'cidrBlock', label: 'CIDR block' },
    { key: 'zone', label: 'Zone' },
    { key: 'visibility', label: 'Visibility' },
  ],
  bucket: [
    { key: 'versioning', label: 'Versioning' },
    { key: 'publicAccess', label: 'Public access' },
    { key: 'storageClass', label: 'Storage class' },
  ],
  database: [
    { key: 'engine', label: 'Engine' },
    { key: 'engineVersion', label: 'Version' },
    { key: 'tier', label: 'Tier' },
    { key: 'highAvailability', label: 'High availability' },
    { key: 'endpoint', label: 'Endpoint' },
  ],
  cache: [
    { key: 'engine', label: 'Engine' },
    { key: 'engineVersion', label: 'Version' },
    { key: 'tier', label: 'Tier' },
    { key: 'endpoint', label: 'Endpoint' },
  ],
  queue: [
    { key: 'fifo', label: 'FIFO' },
    { key: 'url', label: 'URL' },
  ],
  topic: [],
  cluster: [
    { key: 'kubernetesVersion', label: 'Kubernetes version' },
    { key: 'kubernetesClusterName', label: 'Cluster name' },
    { key: 'endpoint', label: 'Endpoint' },
  ],
  function: [{ key: 'runtime', label: 'Runtime' }],
  registry: [
    { key: 'format', label: 'Format' },
    { key: 'url', label: 'URL' },
    { key: 'visibility', label: 'Visibility' },
  ],
  vm: [
    { key: 'machineType', label: 'Machine type' },
    { key: 'image', label: 'Image' },
    { key: 'zone', label: 'Zone' },
  ],
  'dns-zone': [
    { key: 'domain', label: 'Domain' },
    { key: 'visibility', label: 'Visibility' },
    { key: 'nameservers', label: 'Nameservers' },
  ],
  'dns-record': [
    { key: 'domain', label: 'Domain' },
    { key: 'recordType', label: 'Record type' },
    { key: 'values', label: 'Values', format: formatLines },
    { key: 'ttl', label: 'TTL (seconds)' },
    { key: 'proxied', label: 'Proxied' },
    { key: 'routingPolicy', label: 'Routing policy' },
  ],
  certificate: [
    { key: 'domains', label: 'Domains' },
    { key: 'issuer', label: 'Issuer' },
    { key: 'expiresAt', label: 'Expires' },
    { key: 'autoRenew', label: 'Auto-renew' },
  ],
  cdn: [{ key: 'domains', label: 'Domains' }],
  'load-balancer': [
    { key: 'scheme', label: 'Scheme' },
    { key: 'layer', label: 'Layer' },
    { key: 'dnsName', label: 'DNS name' },
  ],
  secret: [{ key: 'rotation', label: 'Rotation' }],
  key: [
    { key: 'purpose', label: 'Purpose' },
    { key: 'protection', label: 'Protection' },
    { key: 'rotation', label: 'Rotation' },
  ],
  identity: [
    { key: 'principal', label: 'Principal' },
    { key: 'principalType', label: 'Principal type' },
  ],
  gateway: [
    { key: 'gatewayType', label: 'Gateway type' },
    { key: 'publicIps', label: 'Public IPs' },
  ],
  firewall: [{ key: 'rules', label: 'Rules', format: formatFirewallRules }],
  'private-endpoint': [{ key: 'dnsName', label: 'DNS name' }],
  'api-gateway': [
    { key: 'protocol', label: 'Protocol' },
    { key: 'endpoint', label: 'Endpoint' },
    { key: 'domains', label: 'Domains' },
  ],
  stream: [
    { key: 'engine', label: 'Engine' },
    { key: 'partitions', label: 'Partitions' },
    { key: 'retention', label: 'Retention' },
  ],
  'container-service': [
    { key: 'image', label: 'Image' },
    { key: 'desiredCount', label: 'Desired count' },
  ],
  warehouse: [
    { key: 'engine', label: 'Engine' },
    { key: 'endpoint', label: 'Endpoint' },
  ],
  filesystem: [
    { key: 'protocol', label: 'Protocol' },
    { key: 'throughput', label: 'Throughput' },
    { key: 'mounts', label: 'Mounted at', format: formatMounts },
  ],
};

/** The fields of a resource's type that are set, as text. */
export function getDetails(
  entity: Entity,
): { key: string; label: string; value: string }[] {
  if (!isCloudResource(entity)) {
    return [];
  }
  const spec = entity.spec as Record<string, unknown>;
  return DETAIL_FIELDS[entity.spec.type].flatMap(
    ({ key, label, format = formatValue }) => {
      const value = format(spec[key]);
      return value ? [{ key, label, value }] : [];
    },
  );
}

interface FirewallRule {
  direction?: 'ingress' | 'egress';
  action?: 'allow' | 'deny';
  protocol?: string;
  ports?: string;
  cidrBlocks?: string[];
  description?: string;
}

/**
 * Firewall rules as text, one per line, e.g. "allow ingress tcp port 443 from
 * 0.0.0.0/0 (HTTPS)".
 */
export function formatFirewallRules(value: unknown): string | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const lines = (value as FirewallRule[]).flatMap(rule => {
    const peer = rule.direction === 'egress' ? 'to' : 'from';
    const line = [
      rule.action,
      rule.direction,
      rule.protocol,
      rule.ports && `port ${rule.ports}`,
      rule.cidrBlocks?.length && `${peer} ${rule.cidrBlocks.join(', ')}`,
      rule.description && `(${rule.description})`,
    ]
      .filter(Boolean)
      .join(' ');
    return line ? [line] : [];
  });
  return lines.length ? lines.join('\n') : undefined;
}

/** Where a file system is mounted, one per line, e.g. "/media in backstage". */
export function formatMounts(value: unknown): string | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return formatLines(
    (value as { by: string; path: string }[]).map(
      ({ by, path }) => `${path} in ${by.replace(/^.*[:/]/, '')}`,
    ),
  );
}

/** A list as text, one per line, for values that can hold commas. */
export function formatLines(value: unknown): string | undefined {
  return Array.isArray(value) && value.length ? value.join('\n') : undefined;
}

/** A field value as text, or `undefined` when there is nothing to show. */
export function formatValue(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (Array.isArray(value)) {
    return value.length ? value.join(', ') : undefined;
  }
  if (typeof value === 'object') {
    const { enabled, interval } = value as {
      enabled?: boolean;
      interval?: string;
    };
    if (enabled === false) {
      return 'Disabled';
    }
    return (
      [enabled ? 'Enabled' : undefined, interval && `every ${interval}`]
        .filter(Boolean)
        .join(', ') || undefined
    );
  }
  return String(value);
}

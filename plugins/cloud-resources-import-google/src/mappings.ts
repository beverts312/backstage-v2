import { ResourceMapping } from '@beverts312/backstage-plugin-cloud-resources-import';

const google = (
  type: ResourceMapping['type'],
  managedFields: string[],
  optIn?: boolean,
): ResourceMapping => ({
  vendor: 'google',
  type,
  managedFields,
  ...(optIn ? { optIn } : {}),
});

/**
 * The types the Google provider imports, and the fields it owns.
 *
 * @public
 */
export const GOOGLE_MAPPINGS: ResourceMapping[] = [
  google('account', ['accountId', 'parent']),
  google('network', ['peers']),
  google('subnet', ['network', 'cidrBlock']),
  google('bucket', ['versioning', 'publicAccess', 'encryptionKey']),
  google('database', [
    'engine',
    'engineVersion',
    'tier',
    'highAvailability',
    'network',
  ]),
  google('cache', ['engine', 'engineVersion', 'tier', 'network']),
  google('topic', ['subscribers']),
  google('cluster', ['kubernetesVersion', 'endpoint', 'network', 'subnets']),
  google('function', ['runtime', 'triggers', 'identity']),
  google('container-service', ['image', 'identity']),
  google('registry', ['format', 'url']),
  google('dns-zone', ['domain', 'visibility', 'nameservers']),
  google('certificate', ['domains', 'expiresAt', 'autoRenew']),
  google('load-balancer', ['scheme', 'layer', 'network', 'subnets']),
  google('secret', ['rotation', 'encryptionKey']),
  google('key', ['purpose', 'protection', 'rotation']),
  google('vm', ['machineType', 'zone', 'network', 'subnet'], true),
  google('identity', ['principal', 'principalType'], true),
];

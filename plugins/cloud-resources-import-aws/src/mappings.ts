import { ResourceMapping } from '@beverts312/backstage-plugin-cloud-resources-import';

const aws = (
  type: ResourceMapping['type'],
  managedFields: string[],
  optIn?: boolean,
): ResourceMapping => ({
  vendor: 'aws',
  type,
  managedFields,
  ...(optIn ? { optIn } : {}),
});

/**
 * The types the AWS provider imports, and the fields it owns.
 *
 * @public
 */
export const AWS_MAPPINGS: ResourceMapping[] = [
  aws('account', ['accountId', 'parent']),
  aws('network', ['cidrBlocks', 'peers']),
  aws('subnet', ['network', 'cidrBlock', 'zone']),
  aws('bucket', ['versioning', 'publicAccess', 'encryptionKey']),
  aws('database', [
    'engine',
    'engineVersion',
    'tier',
    'highAvailability',
    'endpoint',
    'network',
    'subnets',
  ]),
  aws('cache', ['engine', 'engineVersion', 'tier', 'endpoint']),
  aws('queue', ['fifo', 'url', 'deadLetterQueue']),
  aws('topic', ['subscribers']),
  aws('cluster', ['kubernetesVersion', 'endpoint', 'network', 'subnets']),
  aws('function', ['runtime', 'triggers', 'identity', 'network', 'subnets']),
  aws('registry', ['format', 'url', 'visibility']),
  aws('dns-zone', ['domain', 'visibility', 'nameservers']),
  aws(
    'dns-record',
    [
      'dnsZone',
      'domain',
      'recordType',
      'values',
      'ttl',
      'routingPolicy',
      'targets',
    ],
    true,
  ),
  aws('certificate', ['domains', 'issuer', 'autoRenew', 'expiresAt']),
  aws('cdn', ['domains', 'origins']),
  aws('load-balancer', [
    'scheme',
    'layer',
    'dnsName',
    'targets',
    'network',
    'subnets',
  ]),
  aws('secret', ['rotation', 'encryptionKey']),
  aws('key', ['purpose', 'protection', 'rotation']),
  aws('gateway', ['gatewayType', 'networks', 'subnet', 'publicIps']),
  aws('firewall', ['rules', 'appliesTo', 'network']),
  aws('private-endpoint', ['service', 'subnet', 'dnsName', 'network']),
  aws('api-gateway', ['protocol', 'endpoint', 'domains', 'backends']),
  aws('stream', [
    'engine',
    'partitions',
    'retention',
    'consumers',
    'encryptionKey',
  ]),
  aws('container-service', ['image', 'cluster', 'subnets', 'identity']),
  aws('warehouse', [
    'engine',
    'endpoint',
    'encryptionKey',
    'network',
    'subnets',
  ]),
  aws('filesystem', [
    'protocol',
    'throughput',
    'encryptionKey',
    'network',
    'subnets',
  ]),
  aws('vm', ['machineType', 'image', 'zone', 'network', 'subnet'], true),
  aws('identity', ['principal', 'principalType'], true),
];

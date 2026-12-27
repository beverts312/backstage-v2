/**
 * The `spec.type` values the cloud-resources plugin owns. Resources with any
 * other type are left alone.
 *
 * @public
 */
export const CLOUD_RESOURCE_TYPES = [
  'account',
  'network',
  'subnet',
  'bucket',
  'database',
  'cache',
  'queue',
  'topic',
  'cluster',
  'function',
  'registry',
  'vm',
  'dns-zone',
  'dns-record',
  'certificate',
  'cdn',
  'load-balancer',
  'secret',
  'key',
  'identity',
  'gateway',
  'firewall',
  'private-endpoint',
  'api-gateway',
  'stream',
  'container-service',
  'warehouse',
  'filesystem',
] as const;

/**
 * A `spec.type` value owned by the cloud-resources plugin.
 *
 * @public
 */
export type CloudResourceType = (typeof CLOUD_RESOURCE_TYPES)[number];

/**
 * Whether a value is one of the cloud resource types.
 *
 * @public
 */
export function isCloudResourceType(
  value: unknown,
): value is CloudResourceType {
  return (
    typeof value === 'string' &&
    (CLOUD_RESOURCE_TYPES as readonly string[]).includes(value)
  );
}

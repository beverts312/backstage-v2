import { Entity } from '@backstage/catalog-model';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';
import { getCertificateExpiry } from '../certificateExpiry';

export type Risk =
  | 'missing'
  | 'expired'
  | 'expiring'
  | 'public'
  | 'no-encryption-key';

export const RISK_LABELS: Record<Risk, string> = {
  missing: 'Not in catalog',
  expired: 'Expired',
  expiring: 'Expiring soon',
  public: 'Public',
  'no-encryption-key': 'No encryption key',
};

/** Types that hold data and have an `encryptionKey` field. */
const ENCRYPTED_TYPES = ['bucket', 'filesystem', 'stream', 'warehouse'];

const ANYWHERE = ['0.0.0.0/0', '::/0'];

function isPublic(type: string, spec: Record<string, unknown>): boolean {
  switch (type) {
    case 'bucket':
      return spec.publicAccess === true;
    case 'load-balancer':
      return spec.scheme === 'external';
    case 'registry':
      return spec.visibility === 'public';
    case 'firewall':
      return (
        Array.isArray(spec.rules) &&
        spec.rules.some(
          rule =>
            rule?.direction === 'ingress' &&
            rule.action !== 'deny' &&
            Array.isArray(rule.cidrBlocks) &&
            rule.cidrBlocks.some((block: unknown) =>
              ANYWHERE.includes(String(block)),
            ),
        )
      );
    default:
      return false;
  }
}

/**
 * What to flag about a resource, from what the catalog says about it. That can
 * be less than the vendor knows: a bucket without an `encryptionKey` may still
 * be encrypted with a key that the vendor manages.
 */
export function getRisks(entity: Entity | undefined, now?: Date): Risk[] {
  if (!entity) {
    return ['missing'];
  }
  if (!isCloudResource(entity)) {
    return [];
  }
  const { type } = entity.spec;
  const spec = entity.spec as Record<string, unknown>;
  const expiry =
    type === 'certificate'
      ? getCertificateExpiry(spec.expiresAt, now)
      : undefined;
  return [
    ...(expiry ? [expiry] : []),
    ...(isPublic(type, spec) ? (['public'] as const) : []),
    ...(ENCRYPTED_TYPES.includes(type) && !spec.encryptionKey
      ? (['no-encryption-key'] as const)
      : []),
  ];
}

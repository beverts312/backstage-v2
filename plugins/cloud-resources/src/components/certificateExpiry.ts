/** How soon a certificate expires, when it does so soon enough to flag. */
export type CertificateExpiry = 'expired' | 'expiring';

/** Certificates expiring within this many days are flagged. */
export const EXPIRING_WITHIN_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a certificate has expired or expires within 30 days. Returns
 * `undefined` for later dates and for missing or unparseable values.
 */
export function getCertificateExpiry(
  expiresAt: unknown,
  now: Date = new Date(),
): CertificateExpiry | undefined {
  if (typeof expiresAt !== 'string') {
    return undefined;
  }
  const time = Date.parse(expiresAt);
  if (Number.isNaN(time)) {
    return undefined;
  }
  const remaining = time - now.getTime();
  if (remaining < 0) {
    return 'expired';
  }
  return remaining <= EXPIRING_WITHIN_DAYS * DAY_MS ? 'expiring' : undefined;
}

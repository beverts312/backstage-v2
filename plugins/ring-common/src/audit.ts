/**
 * The IDs of the Ring plugin's audit events. Backstage adds who it was and whether it
 * worked. Each has the device in its `meta`, except those of the account.
 *
 * @public
 */
export const RING_AUDIT_EVENTS = {
  link: 'account-link',
  unlink: 'account-unlink',
  snapshot: 'snapshot-view',
  /** Once for all sessions of someone who watches on. */
  live: 'live-view',
  /** Once for all recordings that are chosen together. They are in its `meta`. */
  export: 'recording-export',
} as const;

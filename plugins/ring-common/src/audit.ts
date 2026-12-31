/**
 * The IDs of the Ring plugin's audit events. Backstage adds who it was and whether it
 * worked. Each has the device in its `meta`, except those of the account.
 *
 * @public
 */
export const RING_AUDIT_EVENTS = {
  link: 'account-link',
  unlink: 'account-unlink',
  /** The snapshot of an event. The smart home plugin has the last one, and live video. */
  snapshot: 'snapshot-view',
  /** Once for all recordings that are chosen together. They are in its `meta`. */
  export: 'recording-export',
} as const;

import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  RingDevice,
  RingEventKind,
  RingHistoryPage,
  RingLinkInfo,
  RingSnapshotResult,
} from '@beverts312/backstage-plugin-ring-common';

/**
 * Links a Ring account, and shows its devices and what they recorded.
 *
 * @public
 */
export interface RingApi {
  /** Whether an account is linked. Needs `ring.event.read`. */
  getLink(): Promise<RingLinkInfo>;

  /**
   * Links the account that Ring sent the user here for, with what is in the URL that Ring
   * opened. Needs `ring.account.manage`.
   */
  claimLink(claim: { nonce: string; time: string }): Promise<RingLinkInfo>;

  /** Forgets the account and its tokens. Needs `ring.account.manage`. */
  unlink(): Promise<void>;

  /** All doorbells and cameras, by name. Needs `ring.event.read`. */
  listDevices(): Promise<RingDevice[]>;

  /**
   * What was recorded, the latest first, of one device or all. With a filter, a page can
   * be empty and still have a next one. Needs `ring.event.read`.
   */
  listEvents(filter?: {
    deviceId?: string;
    kind?: RingEventKind;
    cursor?: string;
  }): Promise<RingHistoryPage>;

  /**
   * An image that Ring has already: the last one of the past day, or the one at a time.
   * It is recorded in the audit log. Needs `ring.media.read`.
   */
  getSnapshot(
    deviceId: string,
    options?: { at?: string },
  ): Promise<RingSnapshotResult>;
}

/**
 * The API reference for {@link RingApi}.
 *
 * @public
 */
export const ringApiRef = createApiRef<RingApi>({ id: 'plugin.ring.api' });

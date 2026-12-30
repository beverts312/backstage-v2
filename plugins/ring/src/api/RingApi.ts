import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  RingBucketList,
  RingDevice,
  RingEventKind,
  RingExport,
  RingExportRequest,
  RingExportResult,
  RingHistoryPage,
  RingLinkInfo,
  RingLiveRequest,
  RingLiveVideo,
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

  /**
   * Starts live video, for the WebRTC offer of this browser. It ends by itself in a minute
   * or less; to watch on, start another that `follows` it. Only the first is recorded in the
   * audit log. Needs `ring.media.read`.
   */
  startLive(deviceId: string, request: RingLiveRequest): Promise<RingLiveVideo>;

  /** Ends live video. It is fine if it is over, or if the page is being closed. */
  endLive(id: string): Promise<void>;

  /**
   * The buckets in the catalog that recordings can be copied to. This and all of the
   * following need `ring.recording.export`, and all but `listExports` also need
   * `storage.object.write`.
   */
  listBuckets(): Promise<RingBucketList>;

  /** The last recordings that someone chose to copy, the latest first. */
  listExports(): Promise<RingExport[]>;

  /**
   * Copies recordings to a bucket. The backend does that later. One that was copied
   * before isn't again.
   */
  addExports(request: RingExportRequest): Promise<RingExportResult>;

  /** Tries one again that failed. */
  retryExport(id: string): Promise<RingExport>;
}

/**
 * The API reference for {@link RingApi}.
 *
 * @public
 */
export const ringApiRef = createApiRef<RingApi>({ id: 'plugin.ring.api' });

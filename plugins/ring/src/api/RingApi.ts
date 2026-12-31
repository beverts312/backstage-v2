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
  RingSnapshotResult,
} from '@beverts312/backstage-plugin-ring-common';

/**
 * Links a Ring account, and shows what its devices recorded.
 *
 * @public
 */
export interface RingApi {
  /** Whether an account is linked. Needs `smart-home.camera.read` or `ring.account.manage`. */
  getLink(): Promise<RingLinkInfo>;

  /**
   * Links the account that Ring sent the user here for, with what is in the URL that Ring
   * opened. Needs `ring.account.manage`.
   */
  claimLink(claim: { nonce: string; time: string }): Promise<RingLinkInfo>;

  /** Forgets the account and its tokens. Needs `ring.account.manage`. */
  unlink(): Promise<void>;

  /** All doorbells and cameras, by name. Needs `smart-home.camera.read`. */
  listDevices(): Promise<RingDevice[]>;

  /**
   * What was recorded, the latest first, of one device or all. With a filter, a page can
   * be empty and still have a next one. Needs `smart-home.camera.read`.
   */
  listEvents(filter?: {
    deviceId?: string;
    kind?: RingEventKind;
    cursor?: string;
  }): Promise<RingHistoryPage>;

  /**
   * The image of an event, by a time while it was. It is recorded in the audit log. Needs
   * `smart-home.camera.view`. The smart home API has the last image of a camera.
   */
  getSnapshot(deviceId: string, at: string): Promise<RingSnapshotResult>;

  /**
   * The buckets in the catalog that recordings can be copied to. This and all of the
   * following need `ring.recording.export` and `smart-home.camera.read`, and all but `listExports` also need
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

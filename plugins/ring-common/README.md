# ring-common

Shared contract for the Ring plugins.

- **Types**: `RingDevice`, `RingRecordedEvent`, `RingEvent` and `RingLinkStatus`.
- **Permissions**: `ring.event.read`, `ring.media.read`, `ring.recording.export` and
  `ring.account.manage`, all in `ringPermissions`.
- **Audit events**: `RING_AUDIT_EVENTS` has the IDs for `ring-backend`: `account-link`,
  `account-unlink`, `snapshot-view`, `live-view` and `recording-export`.
- **Entities**: `isRingDevice` and `getRingDeviceId`, for resources of the types
  `ring-camera` and `ring-doorbell` with the annotation `ring.beverts312.io/device-id`.

To use Ring from a backend plugin, see [ring-node](../ring-node/README.md).

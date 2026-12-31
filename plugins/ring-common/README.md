# ring-common

Shared contract for the Ring plugins.

- **Types**: `RingDevice`, `RingRecordedEvent`, `RingEvent` and `RingLinkStatus`.
- **Permissions**: `ring.recording.export` and `ring.account.manage`, both in `ringPermissions`. What cameras
  see and record needs those of [smart-home-common](../smart-home-common/README.md).
- **Audit events**: `RING_AUDIT_EVENTS` has the IDs for `ring-backend`: `account-link`,
  `account-unlink`, `snapshot-view` and `recording-export`.
- **API client**: `DefaultApiClient`, generated from the OpenAPI spec in
  [ring-backend](../ring-backend/README.md).
- **Signals**: `RingSignal`, on `RING_SIGNALS_CHANNEL`.
- **Entities**: `isRingDevice` and `getRingDeviceId`, for entities of kind `Device`
  whose `spec.provider` is `ring`.

To use Ring from a backend plugin, see [ring-node](../ring-node/README.md).

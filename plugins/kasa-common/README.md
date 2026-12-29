# kasa-common

Shared contract for the TP-Link Kasa plugins.

- **Types**: `KasaDevice`, `KasaOutlet`, `KasaStateChange` and `KasaEvent`.
- **API client**: `DefaultApiClient`, generated from the spec in
  [kasa-backend](../kasa-backend/README.md#api). `KASA_SIGNALS_CHANNEL` is the channel
  for live updates.
- **Validation**: `normalizeKasaStateChange` checks a change.
- **Permissions**: `kasaStateReadPermission` and `kasaStateControlPermission`. See
  [kasa-backend](../kasa-backend/README.md) for who has them.
- **Entities**: `isKasaDevice`, and the names of the annotations. See
  [kasa-backend](../kasa-backend/README.md#connecting-devices) for how to use them.

To read and switch devices from a backend plugin, see
[kasa-node](../kasa-node/README.md).

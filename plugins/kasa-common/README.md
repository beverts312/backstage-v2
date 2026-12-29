# kasa-common

Shared contract for the TP-Link Kasa plugins.

- **Types**: `KasaDevice`, `KasaState`, `KasaStateChange` and `KasaEvent`. An
  outlet of a power strip is a device of its own, with a `stripId`.
- **Validation**: `normalizeKasaStateChange` checks a change.
- **Permissions**: `kasaStateReadPermission` and `kasaStateControlPermission`. See
  [kasa-backend](../kasa-backend/README.md) for who has them.
- **Entities**: `isKasaDevice`, `getKasaDeviceId`, `KASA_ENTITY_TYPES` and the
  names of the annotations.

To read and switch devices from a backend plugin, see
[kasa-node](../kasa-node/README.md).

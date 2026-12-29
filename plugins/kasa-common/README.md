# kasa-common

Shared contract for the TP-Link Kasa plugins.

- **Types**: `KasaDevice`, `KasaState`, `KasaStateChange` and `KasaEvent`. An
  outlet of a power strip is a device of its own, with a `stripId`.
- **Validation**: `normalizeKasaStateChange` checks a change.
- **Entities**: `isKasaDevice`, `getKasaDeviceId`, `KASA_ENTITY_TYPES` and the
  names of the annotations.

To read and switch devices from a backend plugin, see
[kasa-node](../kasa-node/README.md).

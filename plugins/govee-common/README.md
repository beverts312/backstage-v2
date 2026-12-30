# govee-common

Shared contract for the Govee plugins.

- **Types**: `GoveeLight`, `GoveeState`, `GoveeStateChange`,
  `GoveeCapabilities` and `GoveeEvent`. State has the same shape as in
  [lights-common](../lights-common/README.md).
- **Permissions**: `goveeStateReadPermission` to see lights, and
  `goveeStateControlPermission` to control them.
- **Entities**: `isGoveeLight` and `getGoveeDeviceId`, for the entities of
  [catalog-backend-module-govee](../catalog-backend-module-govee/README.md).
- **Addresses**: `getGoveeBluetoothMac`, for the Bluetooth MAC address in a device ID.
- **API client**: `DefaultApiClient`, for the API of
  [govee-backend](../govee-backend/README.md).
- **Live updates**: `GOVEE_SIGNALS_CHANNEL`, whose messages are `GoveeEvent`s.
- **Color conversion**: `hexToGoveeRgb` and `goveeRgbToHex`, between `#rrggbb`
  and the numbers Govee uses. A color only sets the tint, as brightness is
  separate.

To read and control lights from a backend plugin, see
[govee-node](../govee-node/README.md).

# nest-common

Shared contract for the Nest plugins.

- **Types**: `NestThermostat`, `NestState`, `NestStateChange` and `NestEvent`.
  Temperatures are always in Celsius.
- **Validation**: `normalizeNestStateChange` checks what can be checked without
  knowing the thermostat.
- **Permissions**: `nestStateReadPermission` and `nestStateControlPermission`. See
  [nest-backend](../nest-backend/README.md#permissions).
- **Entities**: `isNestThermostat` and `getNestDeviceId`, for the entities of
  [catalog-backend-module-nest](../catalog-backend-module-nest/README.md).
- **API client**: `DefaultApiClient`, for the API of
  [nest-backend](../nest-backend/README.md).
- **Live updates**: `NEST_SIGNALS_CHANNEL`, whose messages are `NestEvent`s.
- **Units**: `toDisplayTemperature` and `toCelsius`, between Celsius and what a
  thermostat shows: whole degrees Fahrenheit, or half degrees Celsius.

To read and control thermostats from a backend plugin, see
[nest-node](../nest-node/README.md).

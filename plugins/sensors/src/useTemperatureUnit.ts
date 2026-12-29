import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { TemperatureUnit } from '@beverts312/backstage-plugin-sensors-common';

/** The unit to show temperatures in, by the config. */
export const useTemperatureUnit = (): TemperatureUnit =>
  useApi(configApiRef).getOptionalString('sensors.temperatureUnit') ===
  'fahrenheit'
    ? 'fahrenheit'
    : 'celsius';

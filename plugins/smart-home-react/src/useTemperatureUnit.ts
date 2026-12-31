import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import { TemperatureUnit } from '@beverts312/backstage-plugin-smart-home-common';

/**
 * The unit to show what sensors measure in, by `smartHome.temperatureUnit`.
 *
 * @param fallback - Used if that isn't set. `celsius` by default.
 * @public
 */
export function useTemperatureUnit(
  fallback: TemperatureUnit = 'celsius',
): TemperatureUnit {
  const configured = useApi(configApiRef).getOptionalString(
    'smartHome.temperatureUnit',
  );
  return configured === 'celsius' || configured === 'fahrenheit'
    ? configured
    : fallback;
}

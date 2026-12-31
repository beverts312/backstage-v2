import { InputError } from '@backstage/errors';
import {
  DeviceChange,
  normalizeDeviceChange,
  ThermostatChange,
  ThermostatMode,
} from '@beverts312/backstage-plugin-smart-home-common';

/** One temperature, for whichever of heating and cooling the mode does. */
interface TemperatureRequest {
  thermostat: ThermostatChange & { temperatureCelsius: number };
}

/** What `DeviceController.change` takes. */
export type DeviceChangeRequest = DeviceChange | TemperatureRequest;

export const hasTemperature = (
  request: DeviceChangeRequest,
): request is TemperatureRequest =>
  'thermostat' in request &&
  (request as TemperatureRequest).thermostat?.temperatureCelsius !== undefined;

/** Checks what can be checked without knowing the device. */
export function checkRequest(request: DeviceChangeRequest) {
  if (!hasTemperature(request)) {
    normalizeDeviceChange(request);
    return;
  }
  const { temperatureCelsius, ...change } = request.thermostat;
  if (change.heatCelsius !== undefined || change.coolCelsius !== undefined) {
    throw new InputError('Set one temperature, or heat and cool, but not both');
  }
  // Which of both it will be makes no difference here.
  normalizeDeviceChange({
    thermostat: { ...change, heatCelsius: temperatureCelsius },
  });
}

/** Says whether the temperature is one to heat or to cool to. */
export function toDeviceChange(
  { thermostat }: TemperatureRequest,
  options: { name: string; mode?: ThermostatMode },
): DeviceChange {
  const { name } = options;
  const { temperatureCelsius, ...change } = thermostat;
  switch (change.mode ?? options.mode) {
    case 'heat':
      return { thermostat: { ...change, heatCelsius: temperatureCelsius } };
    case 'cool':
      return { thermostat: { ...change, coolCelsius: temperatureCelsius } };
    case 'heat-cool':
      throw new InputError(
        `${name} both heats and cools. Set heat and cool instead of temperature`,
      );
    case 'off':
      throw new InputError(
        `${name} is off. Set a mode too, to set a temperature`,
      );
    default:
      throw new InputError(
        `The mode of ${name} is not known. Set a mode too, to set a temperature`,
      );
  }
}

import { NestTemperatureScale } from './types';

/**
 * A temperature as a thermostat shows it: in whole degrees Fahrenheit, or half
 * degrees Celsius.
 *
 * @public
 */
export function toDisplayTemperature(
  celsius: number,
  scale: NestTemperatureScale,
): number {
  return scale === 'fahrenheit'
    ? Math.round(celsius * 1.8 + 32)
    : Math.round(celsius * 2) / 2;
}

/**
 * Celsius, from a temperature in the unit that a thermostat shows.
 *
 * @public
 */
export function toCelsius(value: number, scale: NestTemperatureScale): number {
  return scale === 'fahrenheit' ? (value - 32) / 1.8 : value;
}

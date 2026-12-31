import { TemperatureUnit } from '@beverts312/backstage-plugin-smart-home-common';

/** As thermostats show it: in whole °F, or half °C. */
export const toDisplayTemperature = (celsius: number, scale: TemperatureUnit) =>
  scale === 'fahrenheit'
    ? Math.round(celsius * 1.8 + 32)
    : Math.round(celsius * 2) / 2;

/** From a temperature in the unit that a thermostat shows. */
export const toCelsius = (value: number, scale: TemperatureUnit) =>
  scale === 'fahrenheit' ? (value - 32) / 1.8 : value;

export const formatTemperature = (celsius: number, scale: TemperatureUnit) =>
  `${toDisplayTemperature(celsius, scale)} ${
    scale === 'fahrenheit' ? '°F' : '°C'
  }`;

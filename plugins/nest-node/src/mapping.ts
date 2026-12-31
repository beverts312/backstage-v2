import { ThermostatMode } from '@beverts312/backstage-plugin-smart-home-common';
import { ApiTraits, TRAITS } from './google';
import { NestState, NestThermostat } from './types';

const MODES: Record<string, ThermostatMode> = {
  HEAT: 'heat',
  COOL: 'cool',
  HEATCOOL: 'heat-cool',
  OFF: 'off',
};
const HVAC: Record<string, NestState['hvac']> = {
  HEATING: 'heating',
  COOLING: 'cooling',
  OFF: 'off',
};
export const ECO_ON = 'MANUAL_ECO';

export const usesHeat = (mode?: ThermostatMode) =>
  mode === 'heat' || mode === 'heat-cool';
export const usesCool = (mode?: ThermostatMode) =>
  mode === 'cool' || mode === 'heat-cool';

export const toApiMode = (mode: ThermostatMode) =>
  Object.keys(MODES).find(key => MODES[key] === mode)!;

const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The temperatures that it goes back to after eco, if it says so. */
export function toTargets(traits: ApiTraits) {
  const setpoint = traits[TRAITS.setpoint];
  return {
    heatCelsius: number(setpoint?.heatCelsius),
    coolCelsius: number(setpoint?.coolCelsius),
  };
}

export function toThermostat(
  deviceId: string,
  traits: ApiTraits,
  room: string | undefined,
): Omit<NestThermostat, 'limits'> {
  const customName = traits[TRAITS.info]?.customName;
  return {
    deviceId,
    // The name in the app can be empty.
    name:
      (typeof customName === 'string' && customName.trim()) ||
      room ||
      'Nest thermostat',
    ...(room && { room }),
    scale:
      traits[TRAITS.settings]?.temperatureScale === 'FAHRENHEIT'
        ? 'fahrenheit'
        : 'celsius',
    modes: list(traits[TRAITS.mode]?.availableModes).flatMap(
      mode => MODES[String(mode)] ?? [],
    ),
    eco: list(traits[TRAITS.eco]?.availableModes).includes(ECO_ON),
  };
}

export function toState(traits: ApiTraits): NestState {
  const mode = MODES[String(traits[TRAITS.mode]?.mode)];
  const ecoMode = traits[TRAITS.eco]?.mode;
  const eco = ecoMode === undefined ? undefined : ecoMode === ECO_ON;
  const targets = eco
    ? {
        heatCelsius: number(traits[TRAITS.eco]?.heatCelsius),
        coolCelsius: number(traits[TRAITS.eco]?.coolCelsius),
      }
    : toTargets(traits);
  const state: NestState = {
    reachable: traits[TRAITS.connectivity]?.status !== 'OFFLINE',
    temperatureCelsius: number(
      traits[TRAITS.temperature]?.ambientTemperatureCelsius,
    ),
    humidityPercent: number(traits[TRAITS.humidity]?.ambientHumidityPercent),
    mode,
    eco,
    hvac: HVAC[String(traits[TRAITS.hvac]?.status)],
    heatCelsius: usesHeat(mode) ? targets.heatCelsius : undefined,
    coolCelsius: usesCool(mode) ? targets.coolCelsius : undefined,
  };
  return Object.fromEntries(
    Object.entries(state).filter(([, value]) => value !== undefined),
  ) as unknown as NestState;
}

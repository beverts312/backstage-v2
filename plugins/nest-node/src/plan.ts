import { InputError } from '@backstage/errors';
import {
  NestStateChange,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import { TemperatureLimits } from './config';
import { ApiCommand, ApiTraits, TRAITS } from './google';
import {
  ECO_ON,
  toApiMode,
  toState,
  toTargets,
  usesCool,
  usesHeat,
} from './mapping';

/** A command, and what it makes of the traits it changes. */
export interface PlannedCommand extends ApiCommand {
  /** `undefined` for a trait that will be something not known yet. */
  result: ApiTraits;
}

/** Thermostats round, so 50 °F can come back as 9.9953 °C. */
const TOLERANCE = 0.05;

/** One change that does what `first` and then `second` would. */
export function mergeChanges(
  first: NestStateChange | undefined,
  second: NestStateChange,
): NestStateChange {
  const { heatCelsius, coolCelsius, ...settings } = first ?? {};
  const isOver =
    second.eco === true ||
    (second.mode !== undefined && second.mode !== settings.mode);
  return {
    ...settings,
    ...(!isOver && heatCelsius !== undefined && { heatCelsius }),
    ...(!isOver && coolCelsius !== undefined && { coolCelsius }),
    ...second,
  };
}

/**
 * The commands that make a change, in an order that works: a temperature can't
 * be set in eco, or in a mode that does not use it. Throws an `InputError` if
 * the thermostat can't do what is asked, or it is outside the limits.
 */
export function planChange(
  change: NestStateChange,
  thermostat: NestThermostat,
  traits: ApiTraits,
  limits: TemperatureLimits,
): PlannedCommand[] {
  const { name } = thermostat;
  const state = toState(traits);
  const mode = change.mode ?? state.mode;
  const eco = change.eco ?? state.eco ?? false;
  const isNewMode = change.mode !== undefined && change.mode !== state.mode;
  const commands: PlannedCommand[] = [];

  if (change.mode && !thermostat.modes.includes(change.mode)) {
    throw new InputError(
      `Nest ${name} does not support the mode ${change.mode}`,
    );
  }
  if (change.eco && !thermostat.eco) {
    throw new InputError(`Nest ${name} does not support eco`);
  }

  if (change.eco === false && state.eco) {
    commands.push({
      command: 'sdm.devices.commands.ThermostatEco.SetMode',
      params: { mode: 'OFF' },
      result: {
        [TRAITS.eco]: { ...traits[TRAITS.eco], mode: 'OFF' },
        // What it goes back to is only known if it was reported before.
        [TRAITS.setpoint]: undefined,
      },
    });
  }
  if (isNewMode) {
    const apiMode = toApiMode(change.mode!);
    commands.push({
      command: 'sdm.devices.commands.ThermostatMode.SetMode',
      params: { mode: apiMode },
      result: {
        [TRAITS.mode]: { ...traits[TRAITS.mode], mode: apiMode },
        [TRAITS.setpoint]: undefined,
      },
    });
  }

  const { heatCelsius, coolCelsius } = change;
  if (heatCelsius !== undefined || coolCelsius !== undefined) {
    if (eco) {
      throw new InputError(
        `Nest ${name} is in eco. Set eco to false to set a temperature`,
      );
    }
    if (heatCelsius !== undefined && !usesHeat(mode)) {
      throw new InputError(
        `Nest ${name} can't be set to heat to a temperature in the mode ${mode}`,
      );
    }
    if (coolCelsius !== undefined && !usesCool(mode)) {
      throw new InputError(
        `Nest ${name} can't be set to cool to a temperature in the mode ${mode}`,
      );
    }
    for (const value of [heatCelsius, coolCelsius]) {
      if (
        value !== undefined &&
        (value < limits.minCelsius - TOLERANCE ||
          value > limits.maxCelsius + TOLERANCE)
      ) {
        throw new InputError(
          `Temperatures must be from ${limits.minCelsius} to ${limits.maxCelsius} °C`,
        );
      }
    }
    // The other one only stays the same if the mode does.
    const current = isNewMode ? undefined : toTargets(traits);
    const heat = heatCelsius ?? current?.heatCelsius;
    const cool = coolCelsius ?? current?.coolCelsius;
    let command: ApiCommand;
    if (mode === 'heat-cool') {
      if (heat === undefined || cool === undefined) {
        throw new InputError(
          `Set both heatCelsius and coolCelsius for Nest ${name}`,
        );
      }
      if (heat >= cool) {
        throw new InputError(
          `Nest ${name} has to cool to a higher temperature than it heats to`,
        );
      }
      command = {
        command: 'sdm.devices.commands.ThermostatTemperatureSetpoint.SetRange',
        params: { heatCelsius: heat, coolCelsius: cool },
      };
    } else if (mode === 'heat') {
      command = {
        command: 'sdm.devices.commands.ThermostatTemperatureSetpoint.SetHeat',
        params: { heatCelsius },
      };
    } else {
      command = {
        command: 'sdm.devices.commands.ThermostatTemperatureSetpoint.SetCool',
        params: { coolCelsius },
      };
    }
    commands.push({
      ...command,
      result: { [TRAITS.setpoint]: command.params },
    });
  }

  if (change.eco && !state.eco) {
    commands.push({
      command: 'sdm.devices.commands.ThermostatEco.SetMode',
      params: { mode: ECO_ON },
      result: { [TRAITS.eco]: { ...traits[TRAITS.eco], mode: ECO_ON } },
    });
  }
  return commands;
}

import { InputError } from '@backstage/errors';

const MODES = ['heat', 'cool', 'heat-cool', 'off'] as const;

/** @public */
export type ThermostatMode = (typeof MODES)[number];

/** What can be set on a thermostat. @public */
export interface ThermostatCapabilities {
  /** The unit that it shows. Values here are always in Celsius. */
  scale: 'celsius' | 'fahrenheit';
  /** The modes that can be set. */
  modes: ThermostatMode[];
  /** Whether eco can be turned on. */
  eco: boolean;
  /** What temperatures can be set to. */
  limits: { minCelsius: number; maxCelsius: number };
}

/**
 * What a thermostat last reported. What it did not report is left out.
 *
 * @public
 */
export interface ThermostatState {
  /** The temperature it measures. */
  temperatureCelsius?: number;
  humidityPercent?: number;
  mode?: ThermostatMode;
  eco?: boolean;
  /** What the system is doing now. */
  hvac?: 'heating' | 'cooling' | 'off';
  /** It heats below this. In eco, this is the eco temperature. */
  heatCelsius?: number;
  /** It cools above this. In eco, this is the eco temperature. */
  coolCelsius?: number;
}

/**
 * A change to make to a thermostat. Temperatures can only be set in a mode
 * that uses them, and not in eco. A change can also set the mode, or turn eco
 * off, to make that so.
 *
 * @public
 */
export interface ThermostatChange {
  mode?: ThermostatMode;
  eco?: boolean;
  heatCelsius?: number;
  coolCelsius?: number;
}

const FIELDS = ['mode', 'eco', 'heatCelsius', 'coolCelsius'] as const;

/**
 * Checks what can be checked without knowing the thermostat, and leaves out
 * what is undefined. Throws an `InputError` if the change is not valid.
 *
 * @public
 */
export function normalizeThermostatChange(
  change: ThermostatChange,
): ThermostatChange {
  const unknown = Object.keys(change).filter(
    key => !(FIELDS as readonly string[]).includes(key),
  );
  if (unknown.length) {
    throw new InputError(`Unknown thermostat state: ${unknown.join(', ')}`);
  }
  const { mode, eco, heatCelsius, coolCelsius } = change;
  if (FIELDS.every(key => change[key] === undefined)) {
    throw new InputError(`Nothing to change: set ${FIELDS.join(', ')}`);
  }
  if (mode !== undefined && !MODES.includes(mode)) {
    throw new InputError(`mode must be one of ${MODES.join(', ')}`);
  }
  if (eco !== undefined && typeof eco !== 'boolean') {
    throw new InputError('eco must be true or false');
  }
  for (const key of ['heatCelsius', 'coolCelsius'] as const) {
    if (change[key] !== undefined && !Number.isFinite(change[key])) {
      throw new InputError(`${key} must be a number`);
    }
  }
  if (
    heatCelsius !== undefined &&
    coolCelsius !== undefined &&
    heatCelsius >= coolCelsius
  ) {
    throw new InputError('coolCelsius must be higher than heatCelsius');
  }
  return {
    ...(mode !== undefined && { mode }),
    ...(eco !== undefined && { eco }),
    ...(heatCelsius !== undefined && { heatCelsius }),
    ...(coolCelsius !== undefined && { coolCelsius }),
  };
}

/**
 * One change that does what `first` and then `second` would.
 *
 * @public
 */
export function mergeThermostatChanges(
  first: ThermostatChange | undefined,
  second: ThermostatChange,
): ThermostatChange {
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
 * What a state will be after a change. After a new mode, or eco, the
 * temperatures are only known once the thermostat reports them.
 *
 * @public
 */
export function applyThermostatChange(
  state: ThermostatState,
  change: ThermostatChange,
): ThermostatState {
  const { heatCelsius, coolCelsius, ...rest } = state;
  const isOther =
    (change.mode !== undefined && change.mode !== state.mode) ||
    (change.eco !== undefined && change.eco !== (state.eco ?? false));
  return {
    ...rest,
    ...(!isOther && heatCelsius !== undefined && { heatCelsius }),
    ...(!isOther && coolCelsius !== undefined && { coolCelsius }),
    ...change,
  };
}

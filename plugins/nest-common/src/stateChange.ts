import { InputError } from '@backstage/errors';
import { NestMode, NestState, NestStateChange } from './types';

const MODES: NestMode[] = ['heat', 'cool', 'heat-cool', 'off'];
const FIELDS = ['mode', 'eco', 'heatCelsius', 'coolCelsius'] as const;

/**
 * Checks what can be checked without knowing the thermostat, and leaves out
 * what is undefined. Throws an `InputError` if the change is not valid.
 *
 * @public
 */
export function normalizeNestStateChange(
  change: NestStateChange,
): NestStateChange {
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
export function mergeNestStateChanges(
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
 * What a state will be after a change. After a new mode, or eco, the
 * temperatures are only known once the thermostat reports them.
 *
 * @public
 */
export function applyNestStateChange(
  state: NestState,
  change: NestStateChange,
): NestState {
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

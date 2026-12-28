import { InputError } from '@backstage/errors';
import { NestMode, NestStateChange } from './types';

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

import { InputError } from '@backstage/errors';
import { LightSettings, LightStateChange } from './light';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const FIELDS = ['on', 'brightness', 'color', 'temperature'];

/**
 * Checks a change and makes what it implies explicit: setting a brightness,
 * color or temperature turns the light on, and turning a light off ignores
 * the rest. Throws an `InputError` if the change is not valid.
 *
 * @public
 */
export function normalizeLightStateChange(
  change: LightStateChange,
): LightStateChange {
  const unknown = Object.keys(change).filter(key => !FIELDS.includes(key));
  if (unknown.length) {
    throw new InputError(`Unknown light state: ${unknown.join(', ')}`);
  }
  const { on, brightness, color, temperature } = change;
  if (FIELDS.every(key => (change as any)[key] === undefined)) {
    throw new InputError(`Nothing to change: set ${FIELDS.join(', ')}`);
  }
  if (on !== undefined && typeof on !== 'boolean') {
    throw new InputError('on must be true or false');
  }
  if (
    brightness !== undefined &&
    !(Number.isFinite(brightness) && brightness >= 1 && brightness <= 100)
  ) {
    throw new InputError(
      'brightness must be from 1 to 100; to turn a light off, set on to false',
    );
  }
  if (
    color !== undefined &&
    !(typeof color === 'string' && HEX_COLOR.test(color))
  ) {
    throw new InputError('color must look like #rrggbb');
  }
  if (color === '#000000') {
    throw new InputError(
      'color cannot be black; to turn a light off, set on to false',
    );
  }
  if (
    temperature !== undefined &&
    !(
      Number.isFinite(temperature) &&
      temperature >= 1000 &&
      temperature <= 20000
    )
  ) {
    throw new InputError('temperature must be from 1000 to 20000 kelvin');
  }
  if (color !== undefined && temperature !== undefined) {
    throw new InputError('Set either color or temperature, not both');
  }
  if (on === false) {
    return { on };
  }
  return {
    on: true,
    ...(brightness !== undefined ? { brightness } : {}),
    ...(color !== undefined ? { color: color.toLowerCase() } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
  };
}

/**
 * One change that does what `first` and then `second` would.
 *
 * @public
 */
export function mergeLightStateChanges(
  first: LightStateChange | undefined,
  second: LightStateChange,
): LightStateChange {
  if (second.on === false) {
    return { on: false };
  }
  const merged = { ...first, ...second };
  if (merged.on === false) {
    // Setting anything else turns the light on again.
    merged.on = true;
  }
  if (second.color) {
    delete merged.temperature;
  } else if (second.temperature) {
    delete merged.color;
  }
  return merged;
}

/**
 * The state after a change, if all of it is supported.
 *
 * @public
 */
export function applyLightStateChange<TState extends LightSettings>(
  state: TState,
  change: LightStateChange,
): TState {
  if (change.on === false) {
    return { ...state, on: false };
  }
  const next: TState = { ...state, ...change, on: true };
  if (change.color) {
    delete next.temperature;
  } else if (change.temperature) {
    delete next.color;
  }
  return next;
}

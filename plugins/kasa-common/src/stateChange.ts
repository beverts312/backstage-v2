import { InputError } from '@backstage/errors';
import { KasaStateChange } from './types';

const FIELDS = ['on', 'brightness', 'outlet'];

/**
 * Checks a change, and makes explicit that a brightness turns the device on.
 * Throws an `InputError` if it isn't valid.
 *
 * @public
 */
export function normalizeKasaStateChange(
  change: KasaStateChange,
): KasaStateChange {
  const unknown = Object.keys(change).filter(key => !FIELDS.includes(key));
  if (unknown.length) {
    throw new InputError(`Unknown Kasa state: ${unknown.join(', ')}`);
  }
  const { on, brightness, outlet } = change;
  if (on === undefined && brightness === undefined) {
    throw new InputError('Nothing to change: set on or brightness');
  }
  if (on !== undefined && typeof on !== 'boolean') {
    throw new InputError('on must be true or false');
  }
  if (outlet !== undefined && !(Number.isInteger(outlet) && outlet >= 1)) {
    throw new InputError('outlet must be the number of one, from 1');
  }
  const target = outlet === undefined ? {} : { outlet };
  if (brightness === undefined) {
    return { on, ...target };
  }
  if (!(Number.isFinite(brightness) && brightness >= 1 && brightness <= 100)) {
    throw new InputError(
      'brightness must be from 1 to 100; to turn a device off, set on to false',
    );
  }
  if (on === false) {
    throw new InputError('Set either a brightness, or on to false, not both');
  }
  return { on: true, brightness: Math.round(brightness), ...target };
}

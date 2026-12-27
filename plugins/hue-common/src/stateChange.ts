import { normalizeLightStateChange } from '@beverts312/backstage-plugin-lights-common';
import { HueStateChange } from './types';

/**
 * Checks a change and makes what it implies explicit: setting a brightness,
 * color or temperature turns the light on, and turning a light off ignores
 * the rest. Throws an `InputError` if the change is not valid.
 *
 * @public
 */
export function normalizeHueStateChange(
  change: HueStateChange,
): HueStateChange {
  return normalizeLightStateChange(change);
}

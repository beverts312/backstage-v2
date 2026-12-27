import { UbiquitiDeviceType } from './types';

/**
 * What a device mainly is, from its `features` in UniFi's list of devices.
 * (Its details leave out `gateway`, so they can't be used for this.)
 *
 * The order matters: a router can have a built-in switch and Wi-Fi, and some
 * access points have switch ports.
 *
 * @public
 */
export function getUbiquitiDeviceType(
  features: readonly string[],
): UbiquitiDeviceType | undefined {
  if (features.includes('gateway')) return 'router';
  if (features.includes('accessPoint')) return 'access-point';
  if (features.includes('switching')) return 'switch';
  return undefined;
}

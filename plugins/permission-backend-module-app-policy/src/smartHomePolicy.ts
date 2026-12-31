import {
  AuthorizeResult,
  PolicyDecision,
} from '@backstage/plugin-permission-common';
import { PolicyQuery } from '@backstage/plugin-permission-node';
import {
  cameraReadPermission,
  cameraViewPermission,
  lightControlPermission,
  lightReadPermission,
  sensorReadPermission,
  switchControlPermission,
  switchReadPermission,
  thermostatControlPermission,
  thermostatReadPermission,
} from '@beverts312/backstage-plugin-smart-home-common';
import type { PolicyContext } from './AppPermissionPolicy';

const allow: PolicyDecision = { result: AuthorizeResult.ALLOW };
const deny: PolicyDecision = { result: AuthorizeResult.DENY };

const SIGNED_IN = Symbol('anyone signed in');

/** Who has each permission: anyone signed in, or who is in a setting. */
const RULES = new Map<string, typeof SIGNED_IN | string>([
  [lightReadPermission.name, SIGNED_IN],
  [switchReadPermission.name, SIGNED_IN],
  [thermostatReadPermission.name, SIGNED_IN],
  [lightControlPermission.name, 'smartHome.access.light.controllers'],
  [switchControlPermission.name, 'smartHome.access.switch.controllers'],
  [thermostatControlPermission.name, 'smartHome.access.thermostat.controllers'],
  [sensorReadPermission.name, 'smartHome.access.sensor.readers'],
  [cameraReadPermission.name, 'smartHome.access.camera.readers'],
  [cameraViewPermission.name, 'smartHome.access.camera.viewers'],
]);

/** The settings that {@link smartHomePolicy} uses, other than the admins. */
export const SMART_HOME_ACCESS_KEYS = [...RULES.values()].filter(
  rule => rule !== SIGNED_IN,
);

/**
 * The smart home plugin's rules, for the devices of every vendor:
 *
 * - members of `smartHome.admins` may do everything that has a permission here;
 * - anyone signed in may see lights, switches and thermostats;
 * - everything else is only for who is in its setting in `smartHome.access`. None
 *   of these includes another: who may see a camera's events may not see video.
 */
export async function smartHomePolicy(
  { permission }: PolicyQuery,
  context: PolicyContext,
): Promise<PolicyDecision> {
  const rule = RULES.get(permission.name);
  // A new permission is denied until it has a rule, even for admins.
  if (rule === undefined || !context.user) {
    return deny;
  }
  if (rule === SIGNED_IN || (await context.isAdmin('smart-home'))) {
    return allow;
  }
  return (await context.isListedIn(rule)) ? allow : deny;
}

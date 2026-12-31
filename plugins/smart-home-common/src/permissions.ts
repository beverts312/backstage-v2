import {
  BasicPermission,
  createPermission,
} from '@backstage/plugin-permission-common';
import { DeviceCapability } from './constants';
import { ControllableCapability } from './device';

/** Permission to see whether lights are on, and how. @public */
export const lightReadPermission = createPermission({
  name: 'smart-home.light.read',
  attributes: { action: 'read' },
});

/** Permission to control lights. @public */
export const lightControlPermission = createPermission({
  name: 'smart-home.light.control',
  attributes: { action: 'update' },
});

/** Permission to see whether switches, plugs and outlets are on. @public */
export const switchReadPermission = createPermission({
  name: 'smart-home.switch.read',
  attributes: { action: 'read' },
});

/** Permission to switch them, except the protected ones. @public */
export const switchControlPermission = createPermission({
  name: 'smart-home.switch.control',
  attributes: { action: 'update' },
});

/** Permission to see thermostats, with the temperature they report. @public */
export const thermostatReadPermission = createPermission({
  name: 'smart-home.thermostat.read',
  attributes: { action: 'read' },
});

/** Permission to set the temperature, mode and eco of thermostats. @public */
export const thermostatControlPermission = createPermission({
  name: 'smart-home.thermostat.control',
  attributes: { action: 'update' },
});

/**
 * Permission to see what sensors measure. Motion shows whether someone is home,
 * so nobody should have it unless they are granted it.
 *
 * @public
 */
export const sensorReadPermission = createPermission({
  name: 'smart-home.sensor.read',
  attributes: { action: 'read' },
});

/**
 * Permission to see whether cameras are online, and their events. Those show
 * when someone is home.
 *
 * @public
 */
export const cameraReadPermission = createPermission({
  name: 'smart-home.camera.read',
  attributes: { action: 'read' },
});

/** Permission to see snapshots and live video. @public */
export const cameraViewPermission = createPermission({
  name: 'smart-home.camera.view',
  attributes: { action: 'read' },
});

/** What it takes to see the state of each capability. @public */
export const DEVICE_READ_PERMISSIONS: Record<
  DeviceCapability,
  BasicPermission
> = {
  light: lightReadPermission,
  switch: switchReadPermission,
  thermostat: thermostatReadPermission,
  sensor: sensorReadPermission,
  camera: cameraReadPermission,
};

/** What it takes to change each capability. @public */
export const DEVICE_CONTROL_PERMISSIONS: Record<
  ControllableCapability,
  BasicPermission
> = {
  light: lightControlPermission,
  switch: switchControlPermission,
  thermostat: thermostatControlPermission,
};

/** All permissions of the smart home plugin. @public */
export const smartHomePermissions = [
  lightReadPermission,
  lightControlPermission,
  switchReadPermission,
  switchControlPermission,
  thermostatReadPermission,
  thermostatControlPermission,
  sensorReadPermission,
  cameraReadPermission,
  cameraViewPermission,
];

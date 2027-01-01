import { InputError } from '@backstage/errors';
import { CameraCapabilities, CameraState } from './camera';
import { DeviceCapability, DeviceType } from './constants';
import { LightCapabilities, LightSettings, LightStateChange } from './light';
import {
  applyLightStateChange,
  mergeLightStateChanges,
  normalizeLightStateChange,
} from './lightChange';
import { Measure, SensorReadings } from './sensor';
import {
  applySwitchChange,
  normalizeSwitchChange,
  SwitchChange,
  SwitchState,
} from './switch';
import {
  applyThermostatChange,
  mergeThermostatChanges,
  normalizeThermostatChange,
  ThermostatCapabilities,
  ThermostatChange,
  ThermostatState,
} from './thermostat';

/**
 * What a device can do, by capability, with what is specific to it, such as the
 * range of a light. A capability that it doesn't have is left out.
 *
 * @public
 */
export interface DeviceCapabilities {
  light?: LightCapabilities;
  /** A switch has nothing more to say. */
  switch?: {};
  thermostat?: ThermostatCapabilities;
  sensor?: { measures: Measure[] };
  camera?: CameraCapabilities;
}

/** What a device is, according to its vendor. Not its state. @public */
export interface DeviceDescription {
  /** The vendor's own ID, which has to stay the same. */
  deviceId: string;
  /** The name given in the vendor's app. */
  name: string;
  type: DeviceType;
  model?: string;
  capabilities: DeviceCapabilities;
  /** The room it is in, by its name in the vendor's app. Only a suggestion. */
  roomHint?: string;
}

/** How a device itself is doing. What isn't known is left out. @public */
export interface DeviceDiagnostics {
  /** When it last answered, as an ISO 8601 time. */
  lastSeenAt?: string;
  /** How strong its Wi-Fi is, such as -55. Below about -75 is weak. */
  signalDbm?: number;
  firmware?: string;
  hardware?: string;
  batteryPercent?: number;
  /** Whether someone opened or moved it. */
  isTampered?: boolean;
  /** When that was last, as an ISO 8601 time. Some vendors never forget it. */
  tamperedAt?: string;
  /** What a sensor is mounted on. */
  mountedOn?: 'door' | 'window' | 'garage-door';
}

const TAMPERING_IS_RECENT_MS = 24 * 60 * 60_000;

/**
 * Whether someone opened or moved a device in the last 24 hours. Also if it isn't known
 * when that was.
 *
 * @public
 */
export function isTamperedRecently(
  { isTampered, tamperedAt }: DeviceDiagnostics,
  now = Date.now(),
): boolean {
  const age = tamperedAt ? now - Date.parse(tamperedAt) : NaN;
  return isTampered === true && !(age >= TAMPERING_IS_RECENT_MS);
}

/**
 * The state of a device, with a part for each capability. A part is left out if
 * the device doesn't have the capability, its state isn't known, or the user may
 * not see it.
 *
 * @public
 */
export interface DeviceState {
  /** False when it can't be reached. The rest is then what was last known. */
  reachable: boolean;
  light?: LightSettings;
  switch?: SwitchState;
  thermostat?: ThermostatState;
  sensor?: SensorReadings;
  camera?: CameraState;
  diagnostics?: DeviceDiagnostics;
}

/** The capabilities that something can be changed of. @public */
export type ControllableCapability = Extract<
  DeviceCapability,
  'light' | 'switch' | 'thermostat'
>;

/** A change to one capability of a device. @public */
export type DeviceChange =
  | { light: LightStateChange }
  | { switch: SwitchChange }
  | { thermostat: ThermostatChange };

const CONTROLLABLE: readonly string[] = [
  'light',
  'switch',
  'thermostat',
] satisfies ControllableCapability[];

/**
 * Checks what can be checked without knowing the device, and makes explicit what
 * a change implies. Throws an `InputError` if it isn't valid.
 *
 * @public
 */
export function normalizeDeviceChange(change: DeviceChange): DeviceChange {
  const keys = Object.keys(change);
  const [key] = keys;
  if (keys.length !== 1 || !CONTROLLABLE.includes(key)) {
    throw new InputError(
      `A change must have one of ${CONTROLLABLE.join(', ')}, and nothing else`,
    );
  }
  const value: unknown = Object.values(change)[0];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InputError(`${key} must be an object`);
  }
  if ('light' in change) {
    return { light: normalizeLightStateChange(change.light) };
  }
  if ('switch' in change) {
    return { switch: normalizeSwitchChange(change.switch) };
  }
  return { thermostat: normalizeThermostatChange(change.thermostat) };
}

/**
 * Adds a change to those that wait to be made, in as few as possible. They have
 * to be made in order. There is more than one only for different outlets or
 * capabilities.
 *
 * @public
 */
export function queueDeviceChange(
  queue: readonly DeviceChange[],
  change: DeviceChange,
): DeviceChange[] {
  if ('switch' in change) {
    const { outlet } = change.switch;
    return [
      ...queue.filter(
        // One for all outlets also replaces those for one.
        item =>
          !('switch' in item) ||
          (outlet !== undefined && item.switch.outlet !== outlet),
      ),
      change,
    ];
  }
  let isMerged = false;
  const merged = queue.map((item): DeviceChange => {
    if ('light' in item && 'light' in change) {
      isMerged = true;
      return { light: mergeLightStateChanges(item.light, change.light) };
    }
    if ('thermostat' in item && 'thermostat' in change) {
      isMerged = true;
      return {
        thermostat: mergeThermostatChanges(item.thermostat, change.thermostat),
      };
    }
    return item;
  });
  return isMerged ? merged : [...merged, change];
}

/**
 * The state after a change, if all of it is supported. A part that isn't known
 * stays unknown.
 *
 * @public
 */
export function applyDeviceChange(
  state: DeviceState,
  change: DeviceChange,
): DeviceState {
  if ('light' in change) {
    return state.light
      ? { ...state, light: applyLightStateChange(state.light, change.light) }
      : state;
  }
  if ('switch' in change) {
    return state.switch
      ? { ...state, switch: applySwitchChange(state.switch, change.switch) }
      : state;
  }
  return state.thermostat
    ? {
        ...state,
        thermostat: applyThermostatChange(state.thermostat, change.thermostat),
      }
    : state;
}

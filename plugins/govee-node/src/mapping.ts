import {
  GoveeLight,
  goveeRgbToHex,
  GoveeState,
  GoveeStateChange,
  hexToGoveeRgb,
} from '@beverts312/backstage-plugin-govee-common';
import { ApiCapabilityState, ApiCommand, ApiDevice } from './CloudApi';

const LIGHT_TYPE = 'devices.types.light';
const ONLINE_TYPE = 'devices.capabilities.online';

/** These are groups made in the app, which are listed as if they are lights. */
const GROUP_MODELS = ['BaseGroup', 'SameModeGroup', 'DreamViewScenic'];

const POWER = 'powerSwitch';
const BRIGHTNESS = 'brightness';
const COLOR = 'colorRgb';
const TEMPERATURE = 'colorTemperatureK';

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, value));

const find = (device: ApiDevice, instance: string) =>
  device.capabilities?.find(capability => capability.instance === instance);

function rangeOf(device: ApiDevice, instance: string) {
  const range = find(device, instance)?.parameters?.range;
  return range && Number.isFinite(range.min) && range.max > range.min
    ? { min: range.min, max: range.max }
    : undefined;
}

export const isLight = (device: ApiDevice) =>
  device.type === LIGHT_TYPE &&
  !GROUP_MODELS.includes(device.sku) &&
  Boolean(device.device);

/** Whether it can at least be turned on and off. */
export const isControllable = (device: ApiDevice) =>
  find(device, POWER) !== undefined;

export function toLight(device: ApiDevice): GoveeLight {
  const temperature = rangeOf(device, TEMPERATURE);
  return {
    deviceId: device.device,
    name: device.deviceName?.trim() || device.sku,
    model: device.sku,
    capabilities: {
      brightness: rangeOf(device, BRIGHTNESS) !== undefined,
      color: find(device, COLOR) !== undefined,
      ...(temperature && { temperature }),
    },
  };
}

/** What a light really shows for a change: the closest that it can. */
export function toPossible(
  change: GoveeStateChange,
  { capabilities }: GoveeLight,
): GoveeStateChange {
  const { color, temperature } = change;
  return {
    ...change,
    ...(color && { color: goveeRgbToHex(hexToGoveeRgb(color)) }),
    ...(temperature &&
      capabilities.temperature && {
        temperature: Math.round(clamp(temperature, capabilities.temperature)),
      }),
  };
}

/**
 * The commands for a change, which set one thing each. A light is turned on
 * first, as some ignore the rest while they are off.
 */
export function toCommands(
  device: ApiDevice,
  change: GoveeStateChange,
  isOn: boolean,
): ApiCommand[] {
  const command = (instance: string, value: number) => ({
    type: find(device, instance)!.type,
    instance,
    value,
  });
  if (change.on === false) {
    return [command(POWER, 0)];
  }
  const commands: ApiCommand[] = [];
  if (change.color) {
    commands.push(command(COLOR, hexToGoveeRgb(change.color)));
  }
  if (change.temperature) {
    commands.push(command(TEMPERATURE, change.temperature));
  }
  if (change.brightness !== undefined) {
    const range = rangeOf(device, BRIGHTNESS)!;
    commands.push(
      command(
        BRIGHTNESS,
        Math.round(clamp((change.brightness * range.max) / 100, range)),
      ),
    );
  }
  return isOn && commands.length ? commands : [command(POWER, 1), ...commands];
}

export function toState(
  device: ApiDevice,
  capabilities: ApiCapabilityState[],
): GoveeState {
  // Govee leaves the value empty when it does not know it.
  const read = (instance: string) => {
    const value = capabilities.find(c => c.instance === instance)?.state?.value;
    return typeof value === 'number' ? value : undefined;
  };
  const online = capabilities.find(({ type }) => type === ONLINE_TYPE);
  const brightness = read(BRIGHTNESS);
  const brightnessRange = rangeOf(device, BRIGHTNESS);
  // It is 0 while the light shows a color. A light that shows white can also
  // have a color, which says nothing then.
  const temperature = read(TEMPERATURE) || undefined;
  const color =
    temperature === undefined ? goveeRgbToHex(read(COLOR) ?? 0) : undefined;
  return {
    on: read(POWER) === 1,
    ...(brightness !== undefined &&
      brightnessRange && {
        brightness: clamp(
          Math.round((brightness * 100) / brightnessRange.max),
          { min: 1, max: 100 },
        ),
      }),
    ...(color && { color }),
    ...(temperature && { temperature }),
    reachable: online?.state?.value !== false,
  };
}

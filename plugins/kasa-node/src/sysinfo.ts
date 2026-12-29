import { KasaDeviceType } from '@beverts312/backstage-plugin-kasa-common';
import { normalizeMacAddress } from './config';

/** One outlet of a strip. */
export interface OutletInfo {
  deviceId: string;
  /** The ID as the device gave it, to use in commands. */
  commandId: string;
  name: string;
  on: boolean;
}

/** What is used of all that a device says of itself. */
export interface DeviceInfo {
  deviceId: string;
  type: Exclude<KasaDeviceType, 'outlet'>;
  name: string;
  model: string;
  macAddress?: string;
  firmware?: string;
  hardware?: string;
  signalDbm?: number;
  on: boolean;
  brightness?: number;
  /** Empty for a device that isn't a strip. */
  outlets: OutletInfo[];
}

const ID = /^[\w-]{1,64}$/;
const SWITCH_MODEL = /^(HS2|KS2|ES20)/;

const text = (value: unknown) =>
  (typeof value === 'string' && value.trim()) || undefined;

function readId(value: unknown): string {
  if (typeof value !== 'string' || !ID.test(value)) {
    throw new Error('it gave no device ID');
  }
  return value;
}

/** 0 or 1. Anything else must not be taken for off. */
function readOn(value: unknown): boolean {
  if (value !== 0 && value !== 1) {
    throw new Error('it does not say whether it is on');
  }
  return value === 1;
}

/**
 * Takes what is needed from a `get_sysinfo` reply. The rest is dropped here, as
 * it has the location of the home. So errors don't quote it either.
 */
export function readSysinfo(reply: unknown): DeviceInfo {
  const info = reply as Record<string, any> | undefined;
  if (!info || typeof info !== 'object' || (info.err_code ?? 0) !== 0) {
    throw new Error('it gave no information about itself');
  }
  if (!String(info.mic_type ?? info.type).includes('SMARTPLUGSWITCH')) {
    throw new Error('it is not a plug, power strip, switch or dimmer');
  }
  const deviceId = readId(info.deviceId);
  const model = text(info.model)?.replace(/\(.*$/, '') ?? 'unknown';
  const outlets = (Array.isArray(info.children) ? info.children : []).map(
    (child: Record<string, any>, index: number): OutletInfo => {
      const commandId = readId(child?.id);
      return {
        // Some only give the last two digits.
        deviceId: commandId.startsWith(deviceId)
          ? commandId
          : `${deviceId}${commandId}`,
        commandId,
        name: text(child.alias) ?? `Outlet ${index + 1}`,
        on: readOn(child.state),
      };
    },
  );
  const { brightness } = info;
  const isDimmer = !outlets.length && Number.isFinite(brightness);
  let type: DeviceInfo['type'] = 'plug';
  if (outlets.length) {
    type = 'power-strip';
  } else if (isDimmer) {
    type = 'dimmer';
  } else if (SWITCH_MODEL.test(model)) {
    type = 'switch';
  }
  return {
    deviceId,
    type,
    name: text(info.alias) ?? model,
    model,
    macAddress: normalizeMacAddress(String(info.mac ?? info.mic_mac ?? '')),
    firmware: text(info.sw_ver),
    hardware: text(info.hw_ver),
    signalDbm: Number.isFinite(info.rssi) ? info.rssi : undefined,
    on: outlets.length
      ? outlets.some(({ on }) => on)
      : readOn(info.relay_state),
    ...(isDimmer && { brightness: Math.min(100, Math.max(1, brightness)) }),
    outlets,
  };
}

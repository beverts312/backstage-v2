import { ProtectDevice } from '@beverts312/backstage-plugin-protect-node';
import {
  DeviceDiagnostics,
  SensorReadings,
} from '@beverts312/backstage-plugin-smart-home-common';

const MOUNTED_ON: Record<string, DeviceDiagnostics['mountedOn']> = {
  door: 'door',
  window: 'window',
  garage: 'garage-door',
};

/**
 * What a device measures. A value that isn't known is left out, and so is everything if it
 * isn't known when it was last right.
 */
export function toReadings({
  observedAt,
  state,
}: ProtectDevice): SensorReadings {
  if (!observedAt) {
    return {};
  }
  const { contact, humidity, leak, light, motion, temperature } = state;
  return {
    ...(temperature !== undefined && {
      temperature: { value: temperature, observedAt },
    }),
    ...(humidity !== undefined && {
      humidity: { value: humidity, observedAt },
    }),
    ...(light !== undefined && { light: { value: light, observedAt } }),
    ...(motion && { motion: { ...motion, observedAt } }),
    ...(contact && { contact: { ...contact, observedAt } }),
    ...(leak && { leak: { ...leak, observedAt } }),
  };
}

export function toDiagnostics({
  mountType = '',
  observedAt,
  state,
}: ProtectDevice): DeviceDiagnostics {
  const { batteryPercent, tamperedAt } = state;
  const mountedOn = Object.hasOwn(MOUNTED_ON, mountType)
    ? MOUNTED_ON[mountType]
    : undefined;
  return {
    ...(observedAt && { lastSeenAt: observedAt }),
    ...(batteryPercent !== undefined && { batteryPercent }),
    ...(tamperedAt && { isTampered: true, tamperedAt }),
    ...(mountedOn && { mountedOn }),
  };
}

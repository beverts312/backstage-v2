import { InputError } from '@backstage/errors';
import {
  RingDetection,
  RingEvent,
} from '@beverts312/backstage-plugin-ring-common';

/** All others are `other`, such as a parcel, or motion that wasn't looked at. */
const DETECTIONS = new Map<unknown, RingDetection>([
  ['human', 'person'],
  ['vehicle', 'vehicle'],
  ['animal', 'animal'],
]);

function toEvent(
  type: string,
  { source, sub_type: subType }: Record<string, unknown>,
  at: Date,
): RingEvent | undefined {
  if (typeof source !== 'string' || !source) {
    return undefined;
  }
  switch (type) {
    case 'motion_detected':
      // From a sensor, which has no camera.
      return subType === 'glass_break'
        ? undefined
        : {
            type: 'motion',
            deviceId: source,
            at: at.toISOString(),
            detection: DETECTIONS.get(subType) ?? 'other',
          };
    case 'button_press':
      return { type: 'ding', deviceId: source, at: at.toISOString() };
    case 'device_online':
    case 'device_offline':
      return {
        type: 'status',
        deviceId: source,
        online: type === 'device_online',
      };
    case 'device_added':
    case 'device_removed':
      return { type: 'devices' };
    default:
      return undefined;
  }
}

/** Reads a webhook whose signature was checked. */
export function parseWebhook(body: Buffer) {
  let json: any;
  try {
    json = JSON.parse(body.toString('utf8'));
  } catch {
    // Below.
  }
  const requestId = json?.meta?.request_id;
  const accountId = json?.meta?.account_id;
  const type = json?.data?.type;
  const attributes = json?.data?.attributes ?? {};
  const at = new Date(attributes.timestamp ?? json?.meta?.time);
  if (
    [requestId, accountId, type].some(
      value => typeof value !== 'string' || !value || value.length > 255,
    ) ||
    !(at.getTime() > 0)
  ) {
    throw new InputError('This is not a webhook of Ring');
  }
  return {
    requestId: requestId as string,
    accountId: accountId as string,
    at,
    event: toEvent(type, attributes, at),
    isUnlink: type === 'app_integration_removed',
  };
}

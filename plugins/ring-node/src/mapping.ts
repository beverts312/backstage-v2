import {
  RingDevice,
  RingEventKind,
  RingRecordedEvent,
} from '@beverts312/backstage-plugin-ring-common';

const KINDS: Record<string, RingEventKind | undefined> = {
  motion: 'motion',
  ding: 'ding',
  on_demand: 'live',
};

const isoOf = (value: unknown): string | undefined => {
  const time = new Date(value as string | number);
  // Ring has 1970 for a device that never checked in.
  return time.getTime() > 0 ? time.toISOString() : undefined;
};

/** Leaves out devices that have no camera. */
export function toDevices(body: any): RingDevice[] {
  const included = new Map<string, any>(
    (body.included ?? []).map((item: any) => [
      `${item.type}/${item.id}`,
      item.attributes,
    ]),
  );
  return body.data.flatMap((device: any): RingDevice[] => {
    const get = (name: string) => {
      const ref = device.relationships?.[name]?.data;
      return (ref && included.get(`${ref.type}/${ref.id}`)) ?? {};
    };
    const capabilities = get('capabilities');
    if (!capabilities.video || typeof device.id !== 'string') {
      return [];
    }
    const status = get('status');
    const lastSeenAt = status.reported_at && isoOf(status.reported_at);
    return [
      {
        type: capabilities.button_press?.supported ? 'doorbell' : 'camera',
        deviceId: device.id,
        name: device.attributes?.name || 'Ring device',
        online: status.online === true,
        ...(lastSeenAt && { lastSeenAt }),
        hasBattery: capabilities.battery_status?.supported === true,
      },
    ];
  });
}

/** Leaves out events of an unknown kind. */
export function toEvents(body: any, deviceId: string): RingRecordedEvent[] {
  return body.data.flatMap(({ id, attributes }: any): RingRecordedEvent[] => {
    const kind = KINDS[attributes?.event_type];
    const start = isoOf(attributes?.start);
    const end = isoOf(attributes?.end);
    if (!kind || !start || !end || typeof id !== 'string') {
      return [];
    }
    const preroll = attributes.preroll_offset;
    return [
      {
        id,
        deviceId,
        kind,
        start,
        end,
        ...(typeof preroll === 'number' && { prerollMs: preroll }),
      },
    ];
  });
}

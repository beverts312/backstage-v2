import { normalizeMacAddress } from '@beverts312/backstage-plugin-ubiquiti-common';
import { EventLog } from './EventLog';
import { ProtectDevice, ProtectDeviceState, ProtectMeasure } from './types';

/** Something of Protect's API. Nothing in it is certain, so check what is used. */
export type Item = Record<string, unknown>;
type Resource = Item & { id: string; modelKey: string };

const TYPES: Record<string, ProtectDevice['type']> = {
  nvr: 'recorder',
  sensor: 'sensor',
  camera: 'camera',
  light: 'floodlight',
};
const OPENABLE = ['door', 'window', 'garage'];

export const isItem = (value: unknown): value is Item =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const itemOf = (value: unknown): Item => (isItem(value) ? value : {});
const text = (value: unknown) =>
  (typeof value === 'string' && value.trim()) || undefined;
const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const time = (value: unknown) => {
  const ms = number(value);
  return ms && ms > 0 && ms < 8.64e15 ? ms : undefined;
};
const iso = (ms: number | undefined) =>
  ms === undefined ? undefined : new Date(ms).toISOString();
const latest = (...times: Array<number | undefined>) => {
  const known = times.filter(ms => ms !== undefined);
  return known.length ? Math.max(...known) : undefined;
};

/** Without the keys that have no value. */
const compact = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, part]) => part !== undefined),
  ) as T;

/** Changes are partial, also within the objects of a device. */
function merge(current: Item, change: Item): Item {
  return {
    ...current,
    ...Object.fromEntries(
      Object.entries(change).map(([key, value]) => {
        const known = current[key];
        return [
          key,
          isItem(value) && isItem(known) ? merge(known, value) : value,
        ];
      }),
    ),
  };
}

const leakTime = (resource: Item) =>
  latest(time(resource.leakDetectedAt), time(resource.externalLeakDetectedAt));

/** A copy of what is on a console, in Protect's terms, and a view of it. */
export class DeviceStore {
  private resources = new Map<string, Resource>();
  /**
   * Sensors whose current leak time is one of a leak that started while we listened. For
   * others, it isn't known whether that leak is over.
   */
  private readonly leaking = new Set<string>();

  constructor(
    private readonly console: string,
    private readonly events: EventLog,
  ) {}

  /** Replaces everything. */
  load(items: Item[]) {
    const previous = this.resources;
    this.resources = new Map();
    items.forEach(item => {
      if (typeof item.id === 'string') {
        this.set(item as Resource, previous.get(item.id));
      }
    });
  }

  /** Applies a message about devices. What it doesn't know, it ignores. */
  apply(message: Item) {
    for (const item of [message.item].flat()) {
      if (isItem(item)) {
        // A bulk message is one change, for several IDs.
        for (const id of [item.id].flat()) {
          if (typeof id === 'string') {
            this.applyOne(message.type, id, item);
          }
        }
      }
    }
  }

  list(isConnected: boolean): ProtectDevice[] {
    return [...this.resources.values()].map(resource =>
      this.toDevice(resource, isConnected),
    );
  }

  get(id: string): Item | undefined {
    return this.resources.get(id);
  }

  private applyOne(type: unknown, id: string, item: Item) {
    const current = this.resources.get(id);
    if (type === 'remove') {
      this.resources.delete(id);
      this.leaking.delete(id);
    } else if (type === 'add') {
      this.set({ ...item, id } as Resource, current);
    } else if (type === 'update' && current) {
      this.set(
        { ...merge(current, item), id, modelKey: current.modelKey },
        current,
      );
    }
  }

  private set(resource: Resource, previous: Resource | undefined) {
    const { id } = resource;
    if (!Object.hasOwn(TYPES, String(resource.modelKey))) {
      return;
    }
    this.resources.set(id, resource);
    const at = leakTime(resource);
    if (!at) {
      this.leaking.delete(id);
    } else if (
      previous &&
      at > (leakTime(previous) ?? 0) &&
      // The event of its end can arrive before this.
      at > (this.events.get('leak', id).endedAt ?? 0)
    ) {
      this.leaking.add(id);
    }
  }

  private toDevice(resource: Resource, isOnline: boolean): ProtectDevice {
    const type = TYPES[resource.modelKey];
    const model = text(resource.type);
    const measures = measuresOf(type, resource);
    return compact<ProtectDevice>({
      console: this.console,
      deviceId: resource.id,
      type,
      name: text(resource.name) ?? model ?? type,
      model,
      macAddress: normalizeMacAddress(text(resource.mac) ?? ''),
      measures,
      mountType: type === 'sensor' ? text(resource.mountType) : undefined,
      cameraId: type === 'floodlight' ? text(resource.camera) : undefined,
      state: compact<ProtectDeviceState>({
        // A recorder has no state of its own.
        connected:
          isOnline && (type === 'recorder' || resource.state === 'CONNECTED'),
        ...(type === 'sensor' && this.sensorState(resource, measures)),
        ...(type === 'camera' && { motion: this.cameraMotion(resource) }),
        ...(type === 'floodlight' && {
          motion: motionOf(resource.isPirMotionDetected, resource.lastMotion),
        }),
      }),
    });
  }

  private sensorState(
    sensor: Resource,
    measures: ProtectMeasure[],
  ): Omit<ProtectDeviceState, 'connected'> {
    const stats = itemOf(sensor.stats);
    const isOn = (measure: ProtectMeasure) =>
      measures.includes(measure) &&
      itemOf(sensor[`${measure}Settings`]).isEnabled !== false;
    const amount = (measure: 'temperature' | 'humidity' | 'light') =>
      isOn(measure) ? number(itemOf(stats[measure]).value) : undefined;
    const battery = itemOf(sensor.batteryStatus);
    return {
      temperature: amount('temperature'),
      humidity: amount('humidity'),
      light: amount('light'),
      motion: isOn('motion')
        ? motionOf(sensor.isMotionDetected, sensor.motionDetectedAt)
        : undefined,
      contact:
        measures.includes('contact') && typeof sensor.isOpened === 'boolean'
          ? compact({
              open: sensor.isOpened,
              lastChangedAt: iso(time(sensor.openStatusChangedAt)),
            })
          : undefined,
      leak: measures.includes('leak') ? this.leak(sensor) : undefined,
      batteryPercent: number(battery.percentage),
      batteryLow:
        typeof battery.isLow === 'boolean' ? battery.isLow : undefined,
      tamperedAt: iso(time(sensor.tamperingDetectedAt)),
    };
  }

  /** Only `false` if the console said so, by the end of a leak or by having none. */
  private leak(sensor: Resource): ProtectDeviceState['leak'] {
    const settings = itemOf(sensor.leakSettings);
    if (
      settings.isInternalEnabled === false &&
      settings.isExternalEnabled === false
    ) {
      return undefined;
    }
    const { active, lastAt, endedAt = 0 } = this.events.get('leak', sensor.id);
    const known = [sensor.leakDetectedAt, sensor.externalLeakDetectedAt];
    const at = leakTime(sensor);
    let detected: boolean;
    if (active || (this.leaking.has(sensor.id) && at! > endedAt)) {
      detected = true;
    } else if (at ? endedAt >= at : known.includes(null)) {
      detected = false;
    } else {
      return undefined;
    }
    return compact({ detected, lastDetectedAt: iso(latest(at, lastAt)) });
  }

  private cameraMotion({ id }: Resource): ProtectDeviceState['motion'] {
    const { active, lastAt } = this.events.get('motion', id);
    return compact({ detected: active, lastDetectedAt: iso(lastAt) });
  }
}

function motionOf(
  detected: unknown,
  lastAt: unknown,
): ProtectDeviceState['motion'] {
  return typeof detected === 'boolean'
    ? compact({ detected, lastDetectedAt: iso(time(lastAt)) })
    : undefined;
}

function measuresOf(
  type: ProtectDevice['type'],
  resource: Item,
): ProtectMeasure[] {
  if (type === 'recorder') {
    return [];
  }
  if (type !== 'sensor') {
    return ['motion'];
  }
  const flags = itemOf(resource.featureFlags);
  const amounts = ['temperature', 'humidity', 'light', 'motion'] as const;
  return [
    ...amounts.filter(measure => isItem(flags[measure])),
    // One that lies on a shelf has nothing to open.
    ...(isItem(flags.open) && OPENABLE.includes(String(resource.mountType))
      ? (['contact'] as const)
      : []),
    ...(isItem(flags.waterLeak) ? (['leak'] as const) : []),
  ];
}

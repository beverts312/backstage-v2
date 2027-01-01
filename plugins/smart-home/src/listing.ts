import {
  DeviceItem,
  DeviceSpec,
  DeviceType,
  isTamperedRecently,
} from '@beverts312/backstage-plugin-smart-home-common';

/** For devices that are in no known room. */
export const NO_ROOM = 'No room';
/**
 * For devices that are in no room, and hardly need one: a bridge does nothing itself, and
 * the lights of a group are in rooms.
 */
export const NEEDS_NO_ROOM = 'Groups and bridges';
/** In percent. Vendors differ in when they say that a battery is low. */
const LOW_BATTERY = 20;
/** For a vendor or state that isn't known. */
export const UNKNOWN = 'Unknown';

const OFFLINE = 'Offline';

const ROOMLESS_TYPES: DeviceType[] = ['bridge', 'light-group'];

/** A room or outdoor place that devices can be put in. */
export interface Room {
  ref: string;
  title: string;
}

/** Where things are. */
export interface Places {
  /** The names of the rooms of entities, by ref. */
  namesOf: ReadonlyMap<string, string[]>;
  /** Every place that entities are in, by ref. Also buildings. */
  refsOf: ReadonlyMap<string, string[]>;
  rooms: Room[];
}

export const NO_PLACES: Places = {
  namesOf: new Map(),
  refsOf: new Map(),
  rooms: [],
};

/** A device in the catalog. */
export interface CatalogDevice {
  entityRef: string;
  name: string;
  spec: DeviceSpec;
}

/** A device with everything it is grouped and filtered by, as it is shown. */
export interface ListedDevice extends CatalogDevice {
  /** Its state when the list was last loaded, if that is known. */
  item?: DeviceItem;
  /** At least one, which can be {@link NO_ROOM} or {@link NEEDS_NO_ROOM}. */
  rooms: string[];
  /** The refs of the places that it is in. */
  placeRefs: string[];
  /**
   * The room that its vendor says it is in. Not if it is in any place here, such as only in
   * the building, as it would lose its position there.
   */
  suggested?: Room;
  type: string;
  vendor: string;
  state: string;
  /** Whether it is offline, low on battery, or someone tampered with it recently. */
  needsAttention: boolean;
}

/** What to filter by, other than the name. */
const FACETS = {
  room: ({ rooms }: ListedDevice) => rooms,
  type: ({ type }: ListedDevice) => [type],
  vendor: ({ vendor }: ListedDevice) => [vendor],
  state: ({ state }: ListedDevice) => [state],
};
export type Facet = keyof typeof FACETS;
export const FACET_NAMES = Object.keys(FACETS) as Facet[];

const GROUPINGS = { ...FACETS, none: () => [''] };
export type Grouping = keyof typeof GROUPINGS;

export const isGrouping = (value: unknown): value is Grouping =>
  typeof value === 'string' && Object.hasOwn(GROUPINGS, value);

/** One of the values has to match, or any if there are none. */
export type Filters = Record<Facet, string[]> & {
  name: string;
  /** Only those that need it. */
  needsAttention: boolean;
};

export const NO_FILTERS: Filters = {
  name: '',
  needsAttention: false,
  room: [],
  type: [],
  vendor: [],
  state: [],
};

export const isFiltered = (filters: Filters) =>
  filters.name.trim() !== '' ||
  filters.needsAttention ||
  FACET_NAMES.some(facet => filters[facet].length > 0);

export interface DeviceGroup {
  /** Empty if the devices aren't grouped. */
  title: string;
  devices: ListedDevice[];
}

const compare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

/** In the order to show them, after all others. */
const FALLBACKS = [NEEDS_NO_ROOM, NO_ROOM, UNKNOWN];
export const isFallback = (value: string) => FALLBACKS.includes(value);

/** By name, and what isn't known last. */
const compareValues = (a: string, b: string) =>
  FALLBACKS.indexOf(a) - FALLBACKS.indexOf(b) || compare(a, b);

/** `power-strip` as `Power strip`. */
function toTitle(type: string): string {
  const words = type.replace(/-/g, ' ');
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

/**
 * On or off, if it is something that can be. A thermostat is on in any mode but off, and a
 * power strip if any of its outlets is.
 */
export function stateOf(item: DeviceItem | undefined): string {
  const { capabilities = {}, problem, state } = item ?? {};
  // With a problem, there may still be a state, but from before.
  if (!state || problem) {
    return UNKNOWN;
  }
  if (!state.reachable) {
    return OFFLINE;
  }
  const { light, switch: switchState, thermostat } = state;
  const known = [
    light?.on,
    switchState?.on,
    thermostat?.mode && thermostat.mode !== 'off',
  ].filter(on => on !== undefined);
  if (known.length) {
    return known.includes(true) ? 'On' : 'Off';
  }
  return capabilities.light || capabilities.switch || capabilities.thermostat
    ? UNKNOWN
    : 'Online';
}

/** Not if its state isn't known, as that is a problem of its vendor or of access. */
function needsAttention(item: DeviceItem | undefined): boolean {
  const diagnostics = item?.state?.diagnostics ?? {};
  const { batteryPercent } = diagnostics;
  return (
    stateOf(item) === OFFLINE ||
    isTamperedRecently(diagnostics) ||
    (batteryPercent !== undefined && batteryPercent <= LOW_BATTERY)
  );
}

/** Only if exactly one room has that title. Otherwise the user has to choose. */
function findRoom(rooms: Room[], hint: string | undefined): Room | undefined {
  const normalize = (title: string) => title.trim().toLocaleLowerCase();
  const found = hint
    ? rooms.filter(({ title }) => normalize(title) === normalize(hint))
    : [];
  return found.length === 1 ? found[0] : undefined;
}

/**
 * The devices with what they are grouped and filtered by, by name.
 *
 * @param items - Their states, by ref. One without is still listed.
 */
export function toListing(
  devices: CatalogDevice[],
  items: ReadonlyMap<string, DeviceItem>,
  places: Places,
): ListedDevice[] {
  return devices
    .map(device => {
      const { entityRef, spec } = device;
      const item = items.get(entityRef);
      const rooms = places.namesOf.get(entityRef);
      const placeRefs = places.refsOf.get(entityRef) ?? [];
      const noRoom = ROOMLESS_TYPES.includes(spec.type)
        ? NEEDS_NO_ROOM
        : NO_ROOM;
      return {
        ...device,
        item,
        rooms: rooms ?? [noRoom],
        placeRefs,
        suggested: placeRefs.length
          ? undefined
          : findRoom(places.rooms, item?.roomHint),
        type: toTitle(spec.type),
        vendor: spec.vendor ?? UNKNOWN,
        state: stateOf(item),
        needsAttention: needsAttention(item),
      };
    })
    .sort((a, b) => compare(a.name, b.name));
}

/** The name also finds the outlets of a power strip. */
export function filterDevices(
  devices: ListedDevice[],
  filters: Filters,
): ListedDevice[] {
  const text = filters.name.trim().toLocaleLowerCase();
  return devices.filter(
    device =>
      [
        device.name,
        ...(device.item?.state?.switch?.outlets ?? []).map(({ name }) => name),
      ].some(name => name.toLocaleLowerCase().includes(text)) &&
      (!filters.needsAttention || device.needsAttention) &&
      FACET_NAMES.every(
        facet =>
          !filters[facet].length ||
          FACETS[facet](device).some(value => filters[facet].includes(value)),
      ),
  );
}

/** Groups by title. A device in two rooms is in both of their groups. */
export function groupDevices(
  devices: ListedDevice[],
  grouping: Grouping,
): DeviceGroup[] {
  const groups = new Map<string, ListedDevice[]>();
  for (const device of devices) {
    for (const title of GROUPINGS[grouping](device)) {
      groups.set(title, [...(groups.get(title) ?? []), device]);
    }
  }
  return [...groups]
    .map(([title, grouped]) => ({ title, devices: grouped }))
    .sort((a, b) => compareValues(a.title, b.title));
}

/** What can be chosen: what the devices have, and what is chosen already. */
export function optionsOf(
  devices: ListedDevice[],
  facet: Facet,
  chosen: string[],
): string[] {
  return [...new Set([...devices.flatMap(FACETS[facet]), ...chosen])].sort(
    compareValues,
  );
}

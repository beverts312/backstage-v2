import { Device, DeviceState } from '@beverts312/backstage-plugin-lights-react';

/** For devices that are in no known room. */
export const NO_ROOM = 'No room';
/** For a type or state that isn't known. */
export const UNKNOWN = 'Unknown';

/** A device with everything it is grouped and filtered by, as it is shown. */
export interface ListedDevice extends Omit<Device, 'type' | 'room' | 'state'> {
  key: string;
  brand: string;
  type: string;
  state: string;
  /** At least one, which can be {@link NO_ROOM}. */
  rooms: string[];
}

const GROUPINGS = {
  room: ({ rooms }: ListedDevice) => rooms,
  type: ({ type }: ListedDevice) => [type],
  brand: ({ brand }: ListedDevice) => [brand],
  none: () => [''],
};
export type Grouping = keyof typeof GROUPINGS;

export const isGrouping = (value: unknown): value is Grouping =>
  typeof value === 'string' && Object.hasOwn(GROUPINGS, value);

/** What to filter by, other than the name. */
export const FACETS = {
  room: GROUPINGS.room,
  brand: GROUPINGS.brand,
  type: GROUPINGS.type,
  state: ({ state }: ListedDevice) => [state],
};
export type Facet = keyof typeof FACETS;
export const FACET_NAMES = Object.keys(FACETS) as Facet[];

/** One of the values has to match, or any if there are none. */
export type Filters = Record<Facet, string[]> & { name: string };

export interface DeviceGroup {
  /** Empty if the devices aren't grouped. */
  title: string;
  devices: ListedDevice[];
}

const STATES: Record<DeviceState, string> = {
  on: 'On',
  off: 'Off',
  offline: 'Offline',
};

const compare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

const isFallback = (value: string) => value === NO_ROOM || value === UNKNOWN;

/** By name, and what isn't known last. */
const compareValues = (a: string, b: string) =>
  Number(isFallback(a)) - Number(isFallback(b)) || compare(a, b);

/** `power-strip` as `Power strip`. */
function toTitle(type: string): string {
  const words = type.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

/**
 * The devices of all brands, by name.
 *
 * Where the catalog doesn't say in which place a device is, the brand's own app
 * may. The same room can be written in upper or lower case there.
 *
 * @param placesOf - The rooms of entities, by ref.
 */
export function toListing(
  brands: { id: string; brand: string; devices: Device[] }[],
  placesOf: Map<string, string[]>,
): ListedDevice[] {
  const spellings = new Map(
    [...placesOf.values()].flat().map(room => [room.toLocaleLowerCase(), room]),
  );
  const spell = (room: string) => {
    const key = room.trim().toLocaleLowerCase();
    const known = spellings.get(key) ?? room.trim();
    spellings.set(key, known);
    return known;
  };
  return brands
    .flatMap(({ id, brand, devices }) =>
      devices.map(({ type, room, state, ...device }) => ({
        ...device,
        key: `${id}/${device.id}`,
        brand,
        type: type ? toTitle(type) : UNKNOWN,
        state: state ? STATES[state] : UNKNOWN,
        rooms: (device.entityRef && placesOf.get(device.entityRef)) || [
          room?.trim() ? spell(room) : NO_ROOM,
        ],
      })),
    )
    .sort((a, b) => compare(a.name, b.name));
}

export function filterDevices(
  devices: ListedDevice[],
  filters: Filters,
): ListedDevice[] {
  const text = filters.name.trim().toLocaleLowerCase();
  return devices.filter(
    device =>
      [device.name, ...(device.otherNames ?? [])].some(name =>
        name.toLocaleLowerCase().includes(text),
      ) &&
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

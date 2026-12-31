import {
  DeviceItem,
  DeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';

/** For devices that are in no known room. */
export const NO_ROOM = 'No room';
/** For a vendor or state that isn't known. */
export const UNKNOWN = 'Unknown';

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
  /** At least one, which can be {@link NO_ROOM}. */
  rooms: string[];
  type: string;
  vendor: string;
  state: string;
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
export type Filters = Record<Facet, string[]> & { name: string };

export const NO_FILTERS: Filters = {
  name: '',
  room: [],
  type: [],
  vendor: [],
  state: [],
};

export const isFiltered = (filters: Filters) =>
  filters.name.trim() !== '' ||
  FACET_NAMES.some(facet => filters[facet].length > 0);

export interface DeviceGroup {
  /** Empty if the devices aren't grouped. */
  title: string;
  devices: ListedDevice[];
}

const compare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

const isFallback = (value: string) => value === NO_ROOM || value === UNKNOWN;

/** By name, and what isn't known last. */
const compareValues = (a: string, b: string) =>
  Number(isFallback(a)) - Number(isFallback(b)) || compare(a, b);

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
    return 'Offline';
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

/**
 * The devices with what they are grouped and filtered by, by name.
 *
 * @param items - Their states, by ref. One without is still listed.
 * @param placesOf - The rooms of entities, by ref.
 */
export function toListing(
  devices: CatalogDevice[],
  items: ReadonlyMap<string, DeviceItem>,
  placesOf: ReadonlyMap<string, string[]>,
): ListedDevice[] {
  return devices
    .map(device => {
      const item = items.get(device.entityRef);
      return {
        ...device,
        item,
        rooms: placesOf.get(device.entityRef) ?? [NO_ROOM],
        type: toTitle(device.spec.type),
        vendor: device.spec.vendor ?? UNKNOWN,
        state: stateOf(item),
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

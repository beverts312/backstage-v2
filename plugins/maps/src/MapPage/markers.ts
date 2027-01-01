import {
  LocatedMedia,
  Location,
  Position,
} from '@beverts312/backstage-plugin-maps-common';

export type Precision = Position['precision'];

/** One marker, for everything that is at the same position with the same precision. */
export interface MarkerGroup {
  id: string;
  label: string;
  position: Position;
  locations: Location[];
}

const AREAS = { city: 'city', region: 'state or region', country: 'country' };

/** What a position means, as nothing may seem more exact than it is. */
export function getLabel({ address, type }: Location, precision: Precision) {
  if (precision === 'address') {
    return address;
  }
  if (type === 'building') {
    // The text can have a street that wasn't found, so "In" could be wrong.
    return `${address} (found: ${AREAS[precision]})`;
  }
  return precision === 'city' ? `In ${address}` : `Somewhere in ${address}`;
}

/** Never has an area and an exact position in one marker. */
export function groupByPosition(locations: Location[]): MarkerGroup[] {
  const groups = new Map<string, MarkerGroup>();
  for (const location of locations) {
    const { position, type } = location;
    if (position) {
      const { latitude, longitude, precision } = position;
      // To a meter, as texts for the same place can differ a little.
      const key = [precision, latitude.toFixed(5), longitude.toFixed(5)].join();
      const group = groups.get(key);
      if (group) {
        group.locations.push(location);
        // What only names the area says best what they share.
        if (precision !== 'address' && type === 'person') {
          group.label = getLabel(location, precision);
        }
      } else {
        groups.set(key, {
          id: key,
          label: getLabel(location, precision),
          position,
          locations: [location],
        });
      }
    }
  }
  return [...groups.values()];
}

/** Media assets at the same spot, which zooming in can't tell apart. */
export interface MediaGroup {
  /** Has nothing but the position, as Google's script sees it. */
  id: string;
  latitude: number;
  longitude: number;
  assets: LocatedMedia[];
}

/** The frame puts those that are close together in one marker, depending on the zoom. */
export function groupMedia(media: LocatedMedia[]): MediaGroup[] {
  const groups = new Map<string, MediaGroup>();
  for (const asset of media) {
    const { latitude, longitude } = asset;
    // To a meter, as for locations.
    const id = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
    const group = groups.get(id);
    if (group) {
      group.assets.push(asset);
    } else {
      groups.set(id, { id, latitude, longitude, assets: [asset] });
    }
  }
  return [...groups.values()];
}

/** The assets in the groups with these IDs, by title. */
export function getAssets(groups: MediaGroup[], ids: string[] = []) {
  const wanted = new Set(ids);
  return groups
    .filter(({ id }) => wanted.has(id))
    .flatMap(({ assets }) => assets)
    .sort((a, b) => a.title.localeCompare(b.title));
}

import { Location, Position } from '@beverts312/backstage-plugin-maps-common';

export type Precision = Position['precision'];

/** One marker, for everything that is at the same position with the same precision. */
export interface MarkerGroup {
  id: string;
  label: string;
  position: Position;
  locations: Location[];
}

const WIDER = { city: 'city', region: 'state or region', country: 'country' };

/** What a position means, as nothing may seem more exact than it is. */
export function getLabel({ address, type }: Location, precision: Precision) {
  if (precision === 'address') {
    return address;
  }
  if (type === 'building') {
    // The text has a street that wasn't found, so "In" would be wrong.
    return `${address} (only the ${WIDER[precision]} was found)`;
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
        if (precision !== 'address' && type === 'contact') {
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

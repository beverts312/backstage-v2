import { Position } from '@beverts312/backstage-plugin-maps-common';

/**
 * Google's types of results for each precision, the widest first. A result can have several.
 * What is between two of ours, such as a postcode or a street, is in the wider one.
 */
const TYPES: [Position['precision'], RegExp][] = [
  ['country', /^(continent|country)$/],
  [
    'region',
    /^(administrative_area_level_\d|colloquial_area|natural_feature|archipelago)$/,
  ],
  [
    'city',
    /^(locality|postal_town|sublocality.*|neighborhood|postal_code.*|route|intersection)$/,
  ],
  [
    'address',
    /^(street_address|street_number|premise|subpremise|plus_code|establishment|point_of_interest|airport|park|landmark)$/,
  ],
];

/** How exact a result is. The widest if Google has a type that isn't known here. */
export function getPrecision(types: string[]): Position['precision'] {
  const match = TYPES.find(([, pattern]) =>
    types.some(type => pattern.test(type)),
  );
  return match?.[0] ?? 'country';
}

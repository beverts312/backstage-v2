import {
  Address,
  PlaceUnits,
  Point,
  addressLines,
  getArea,
} from '@beverts312/backstage-plugin-places-common';

export const mapUrl = (address: Address) =>
  `https://www.google.com/maps/search/?${new URLSearchParams({
    api: '1',
    query: addressLines(address).join(', '),
  })}`;

export function formatArea(outlines: Point[][], units: PlaceUnits): string {
  const area = outlines.reduce((sum, outline) => sum + getArea(outline), 0);
  return `${area.toLocaleString(undefined, {
    maximumFractionDigits: units === 'm' ? 1 : 0,
  })} ${units}²`;
}

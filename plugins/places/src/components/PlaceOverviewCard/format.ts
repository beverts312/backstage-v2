import {
  Address,
  PlaceUnits,
  Point,
  getArea,
} from '@beverts312/backstage-plugin-places-common';

/** An address as on an envelope. */
export function addressLines(address: Address): string[] {
  const { street, city, region, postalCode, country } = address;
  const regionAndCode = [region, postalCode].filter(Boolean).join(' ');
  return [
    street,
    [city, regionAndCode].filter(Boolean).join(', '),
    country,
  ].filter((line): line is string => Boolean(line));
}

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

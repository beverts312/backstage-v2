import { Address } from './types';

/** The lines of an address, as on an envelope. @public */
export function addressLines(address: Address): string[] {
  const { street, city, region, postalCode, country } = address;
  const regionAndCode = [region, postalCode].filter(Boolean).join(' ');
  return [
    street,
    [city, regionAndCode].filter(Boolean).join(', '),
    country,
  ].filter((line): line is string => Boolean(line));
}

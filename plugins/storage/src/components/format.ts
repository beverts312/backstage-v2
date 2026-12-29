import { ResponseError } from '@backstage/errors';

const UNITS = ['kB', 'MB', 'GB', 'TB', 'PB'];

/** Such as `1.5 MB`. */
export function formatSize(bytes: number): string {
  if (bytes < 1000) {
    return `${bytes} B`;
  }
  let value = bytes;
  let unit = -1;
  // What would be rounded to 1000 gets the next unit.
  while (value >= 999.95 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${UNITS[unit]}`;
}

/** The name of an object or folder without the folders it is in. */
export const baseName = (key: string) =>
  key.replace(/\/$/, '').split('/').pop()!;

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

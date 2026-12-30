import {
  MediaFile,
  MediaLocation,
} from '@beverts312/backstage-plugin-media-common';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** Such as `8.1 GB`, in thousands, as storage providers count. */
export function formatSize(bytes: number): string {
  let value = bytes;
  let unit = 0;
  // From 999.5 on, it would round to 1000.
  while (value >= 999.5 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  const digits = unit > 0 && value < 9.95 ? 1 : 0;
  return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

/** Such as `1:33` or `1:02:05`. */
export function formatDuration(seconds: number): string {
  const total = Math.max(1, Math.round(seconds));
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return hours
    ? `${hours}:${pad(minutes)}:${pad(total % 60)}`
    : `${minutes}:${pad(total % 60)}`;
}

/** A date, or a date and time in the viewer's own time zone. */
export function formatCapturedAt(value: string): string {
  const date = new Date(value);
  return value.includes('T')
    ? date.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })
    : // In UTC on both sides, so that it can't become the day before.
      date.toLocaleDateString(undefined, {
        dateStyle: 'long',
        timeZone: 'UTC',
      });
}

/** Such as `Original` or `Proxy (720p)`. */
export function nameFile({ role, label }: MediaFile): string {
  if (role === 'other') {
    return label ?? 'Other';
  }
  const name = role[0].toLocaleUpperCase('en-US') + role.slice(1);
  return label ? `${name} (${label})` : name;
}

/** What is known of a file, such as `video/mp4 · h264 · 1920×1080 · 8.1 GB`. */
export function describeFile(file: MediaFile): string {
  const { mimeType, codec, width, height, size } = file;
  return [
    mimeType,
    codec,
    width && height && `${width}×${height}`,
    size !== undefined && formatSize(size),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Such as `160 kbit/s` or `12.5 Mbit/s`. */
export function formatBitrate(bitsPerSecond: number): string {
  return bitsPerSecond < 1e6
    ? `${Math.round(bitsPerSecond / 1e3)} kbit/s`
    : `${Number((bitsPerSecond / 1e6).toFixed(1))} Mbit/s`;
}

export function formatChannels(count: number): string {
  return { 1: 'mono', 2: 'stereo' }[count] ?? `${count} channels`;
}

/** Such as `37.3349° N, 122.009° W, 10.5 m`. */
export function formatLocation(location: MediaLocation): string {
  const { latitude, longitude, altitude } = location;
  return [
    `${Math.abs(latitude)}° ${latitude < 0 ? 'S' : 'N'}`,
    `${Math.abs(longitude)}° ${longitude < 0 ? 'W' : 'E'}`,
    ...(altitude === undefined ? [] : [`${altitude} m`]),
  ].join(', ');
}

/** Such as `1/250 s` or `2 s`. */
export function formatShutter(seconds: number): string {
  // From about a third of a second on, cameras show it as a decimal.
  return seconds < 0.3
    ? `1/${Math.round(1 / seconds)} s`
    : `${Number(seconds.toFixed(1))} s`;
}

/** Such as `6.8 mm (24 mm equivalent)`. */
export function formatFocalLength(
  length?: number,
  equivalent?: number,
): string | undefined {
  if (!length) {
    return equivalent ? `${equivalent} mm equivalent` : undefined;
  }
  return equivalent && equivalent !== length
    ? `${length} mm (${equivalent} mm equivalent)`
    : `${length} mm`;
}

/** In USD, such as `$1.50`. */
export function formatCost(usd: number): string {
  return usd > 0 && usd < 0.01
    ? 'less than $0.01'
    : usd.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/** A part of a whole, such as `12%` for 0.12. */
export function formatShare(share: number): string {
  if (share > 0 && share < 0.01) {
    return '<1%';
  }
  // Not all of it, if there is something else.
  return share < 1 && share > 0.99 ? '>99%' : `${Math.round(share * 100)}%`;
}

const UNITS = [
  ['day', 24 * 60 * 60_000],
  ['hour', 60 * 60_000],
  ['minute', 60_000],
] as const;

/** How long ago a time was, such as `just now` or `5 minutes ago`. @public */
export function ago(time: string, now = Date.now(), locale?: string): string {
  const age = now - Date.parse(time);
  if (Number.isNaN(age)) {
    return 'at an unknown time';
  }
  const unit = UNITS.find(([, ms]) => age >= ms);
  // Also if the sensor's clock is ahead.
  return unit
    ? new Intl.RelativeTimeFormat(locale).format(
        -Math.floor(age / unit[1]),
        unit[0],
      )
    : 'just now';
}

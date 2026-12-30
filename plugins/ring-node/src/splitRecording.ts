/** The most that Ring gives at once. */
export const MAX_RECORDING_MS = 15 * 60_000;

/**
 * Splits the time of a recording into parts of at most 15 minutes, which is the most that
 * Ring gives at once.
 *
 * @public
 */
export function splitRecording(
  start: Date,
  end: Date,
): Array<{ start: Date; end: Date }> {
  const parts = [];
  for (let at = start.getTime(); at < end.getTime(); at += MAX_RECORDING_MS) {
    parts.push({
      start: new Date(at),
      end: new Date(Math.min(at + MAX_RECORDING_MS, end.getTime())),
    });
  }
  return parts;
}

import { TemporalWorkflowStatus } from '@beverts312/backstage-plugin-temporal-common';

export const DEFAULT_LIMIT = 50;

/** By their number in Temporal's API. */
export const STATUSES: Record<number, TemporalWorkflowStatus> = {
  1: 'running',
  2: 'completed',
  3: 'failed',
  4: 'canceled',
  5: 'terminated',
  6: 'continued-as-new',
  7: 'timed-out',
  8: 'paused',
};

/** Leaves out what is not set, as `null`, `undefined`, an empty text or 0. */
export function present<T extends object>(
  values: T,
): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value),
  ) as { [K in keyof T]?: NonNullable<T[K]> };
}

/** The parts of Temporal's timestamps and durations that are used here. */
interface RawTime {
  /** A 64-bit number. */
  seconds?: { toString(): string } | null;
  nanos?: number | null;
}

export function toTime(time: RawTime | null | undefined): string | undefined {
  if (!time) {
    return undefined;
  }
  const ms = Number(time.seconds ?? 0) * 1000 + (time.nanos ?? 0) / 1e6;
  return new Date(ms).toISOString();
}

/** Undefined for 0, which Temporal uses for a duration that is not set. */
export function toSeconds(
  duration: RawTime | null | undefined,
): number | undefined {
  const milliseconds = Math.round((duration?.nanos ?? 0) / 1e6);
  return Number(duration?.seconds ?? 0) + milliseconds / 1000 || undefined;
}

export function toCursor(token: Uint8Array | null | undefined): {
  nextCursor?: string;
} {
  return present({
    nextCursor: Buffer.from(token ?? []).toString('base64url'),
  });
}

export function fromCursor(cursor: string | undefined): {
  nextPageToken?: Uint8Array;
} {
  return cursor ? { nextPageToken: Buffer.from(cursor, 'base64url') } : {};
}

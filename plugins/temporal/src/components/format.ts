import {
  TemporalWorkflowRun,
  TemporalWorkflowStatus,
} from '@beverts312/backstage-plugin-temporal-common';

export const STATUSES: Record<
  TemporalWorkflowStatus,
  { label: string; color?: 'success' | 'danger' | 'warning' | 'info' }
> = {
  running: { label: 'Running', color: 'info' },
  completed: { label: 'Completed', color: 'success' },
  failed: { label: 'Failed', color: 'danger' },
  canceled: { label: 'Canceled', color: 'warning' },
  terminated: { label: 'Terminated', color: 'warning' },
  'timed-out': { label: 'Timed out', color: 'danger' },
  'continued-as-new': { label: 'Continued as new' },
  paused: { label: 'Paused', color: 'warning' },
};

export const formatTime = (time: string | undefined) =>
  time
    ? new Date(time).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      })
    : '';

const UNITS: Array<[seconds: number, unit: string]> = [
  [86_400, 'd'],
  [3_600, 'h'],
  [60, 'm'],
  [1, 's'],
];

/** `90061` → `1d 1h`: the largest unit, and the one after it. */
export function formatDuration(seconds: number): string {
  if (seconds < 1) {
    return `${Math.max(0, Math.round(seconds * 1000))}ms`;
  }
  const first = UNITS.findIndex(([size]) => seconds >= size);
  let rest = Math.floor(seconds);
  return UNITS.slice(first, first + 2)
    .map(([size, unit]) => {
      const count = Math.floor(rest / size);
      rest %= size;
      return count ? `${count}${unit}` : '';
    })
    .filter(Boolean)
    .join(' ');
}

/** How long a run took. Empty while it runs. */
export function durationOf({ startTime, closeTime }: TemporalWorkflowRun) {
  return startTime && closeTime
    ? formatDuration((Date.parse(closeTime) - Date.parse(startTime)) / 1000)
    : '';
}

export function formatRetention(seconds: number | undefined): string {
  if (!seconds) {
    return '';
  }
  const days = seconds / 86_400;
  if (Number.isInteger(days)) {
    return days === 1 ? '1 day' : `${days} days`;
  }
  return formatDuration(seconds);
}

export function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} bytes` : `${Math.round(bytes / 1024)} KB`;
}

/** A table crashes if a row has the same ID as a column. */
export const rowId = (name: string) => `row/${name}`;

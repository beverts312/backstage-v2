import { ResponseError } from '@backstage/errors';
import {
  RingDeviceType,
  RingEventKind,
  RingExport,
  RingHistoryEvent,
} from '@beverts312/backstage-plugin-ring-common';

export const KINDS: Record<RingEventKind, string> = {
  motion: 'Motion',
  ding: 'Doorbell press',
  live: 'Live view',
};

export const DEVICE_TYPES: Record<RingDeviceType, string> = {
  camera: 'Camera',
  doorbell: 'Doorbell',
};

export const formatTime = (time: string) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

/** Such as `Motion: person, vehicle`. */
export function describeEvent({ kind, detections }: RingHistoryEvent): string {
  const seen = detections.filter(detection => detection !== 'other');
  return seen.length ? `${KINDS[kind]}: ${seen.join(', ')}` : KINDS[kind];
}

/** Such as `1 min 5 s`. */
export function formatLength({
  start,
  end,
}: Pick<RingHistoryEvent, 'start' | 'end'>): string {
  const seconds = Math.round(
    (new Date(end).getTime() - new Date(start).getTime()) / 1000,
  );
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

/** When there is most to see: just after it began, without what is from before. */
export function snapshotTimeOf(event: RingHistoryEvent): string {
  const end = new Date(event.end).getTime();
  const begin = new Date(event.start).getTime() + (event.prerollMs ?? 0);
  return new Date(Math.min(begin + 1000, end)).toISOString();
}

/** The file, or the first of several. */
export function describeFiles({ files }: Pick<RingExport, 'files'>): string {
  const more = files.length - 1;
  return `${files[0]?.key ?? ''}${more > 0 ? ` and ${more} more` : ''}`;
}

/** Such as `Front door: person, Dec 29, 2026, 2:05 PM`. */
export function titleOfAsset(device: string, event: RingHistoryEvent): string {
  const seen = event.detections.filter(detection => detection !== 'other');
  const what = seen.length
    ? seen.join(', ')
    : KINDS[event.kind].toLocaleLowerCase();
  const time = new Date(event.start).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return `${device}: ${what}, ${time}`;
}

/** In the backend's own words, if it is from there. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

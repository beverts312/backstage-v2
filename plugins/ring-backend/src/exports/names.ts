import { createHash } from 'node:crypto';
import { RingEventKind } from '@beverts312/backstage-plugin-ring-common';

/** Says which event a file is of, without Ring's ID. */
export const hashOf = (eventId: string) =>
  createHash('sha256').update(eventId).digest('hex').slice(0, 32);

/** `Front door` as `front-door`. */
export function toFolderName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return slug || 'camera';
}

/** `<folder>/2026/12/30/170801Z-motion-3f9a1c22.mp4`, in UTC. */
export function toKey(options: {
  folder: string;
  eventId: string;
  kind: RingEventKind;
  start: Date;
}): string {
  const { folder, eventId, kind, start } = options;
  const [day, time] = start.toISOString().split('T');
  const id = hashOf(eventId).slice(0, 8);
  return `${folder}/${day.replaceAll('-', '/')}/${time
    .slice(0, 8)
    .replaceAll(':', '')}Z-${kind}-${id}.mp4`;
}

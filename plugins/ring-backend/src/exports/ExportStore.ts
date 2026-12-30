import { randomUUID } from 'node:crypto';
import {
  RingEventKind,
  RingExport,
} from '@beverts312/backstage-plugin-ring-common';
import { Knex } from 'knex';
import { ExportTarget } from './destination';

const TABLE = 'ring_exports';
/** A backend that runs an export says so more often than this, or it is gone. */
export const LEASE_MS = 60_000;

/** A file in the bucket or file system, with the part of the recording that it has. */
export interface ExportedFile {
  key: string;
  size: number;
  isPartial: boolean;
  end: string;
  /**
   * It was about to be written, to where there was no file with its name. So if there is
   * one now, it is this. Only for what can't have that in the file's metadata.
   */
  isPending?: boolean;
}

/** Where to copy recordings to. */
export interface ExportDestination {
  bucketRef: string;
  target: ExportTarget;
  /** With that of the camera. */
  folder: string;
  audio: boolean;
}

export interface NewExport extends ExportDestination {
  eventId: string;
  deviceId: string;
  kind: RingEventKind;
  start: Date;
  end: Date;
  createdBy: string;
}

export interface StoredExport extends NewExport {
  id: string;
  status: RingExport['status'];
  error?: string;
  files: ExportedFile[];
  /** Those that failed since the last file. */
  attempts: number;
  /** Changes when another backend takes over. */
  claim: string;
  createdAt: Date;
  /** Undefined if nobody asked to make a media asset of it. */
  import?: ImportState;
}

export interface ImportState {
  status: 'waiting' | 'done' | 'failed';
  /** Why it failed, or what else did not work. */
  error?: string;
}

type Change = Partial<
  Pick<StoredExport, 'status' | 'files' | 'attempts'> & {
    error: string | null;
    nextAt: Date;
  }
>;

function toImportState(row: any): ImportState | undefined {
  if (!row.import_status) {
    return undefined;
  }
  if (
    row.import_status === 'waiting' &&
    new Date(row.import_until).getTime() < Date.now()
  ) {
    return { status: 'failed', error: 'Backstage was restarted' };
  }
  return {
    status: row.import_status,
    ...(row.import_error && { error: row.import_error }),
  };
}

const toExport = (row: any): StoredExport => ({
  id: row.id,
  eventId: row.event_id,
  deviceId: row.device_id,
  kind: row.kind,
  // SQLite gives numbers.
  start: new Date(row.start_at),
  end: new Date(row.end_at),
  audio: Boolean(row.audio),
  bucketRef: row.bucket_ref,
  target: JSON.parse(row.target),
  folder: row.folder,
  status: row.status,
  ...(row.error && { error: row.error }),
  files: JSON.parse(row.files),
  attempts: row.attempts,
  claim: row.claim,
  createdBy: row.created_by,
  createdAt: new Date(row.created_at),
  import: toImportState(row),
});

const destinationColumns = (to: ExportDestination) => ({
  bucket_ref: to.bucketRef,
  target: JSON.stringify(to.target),
  folder: to.folder,
  audio: to.audio,
});

const queued = () => ({
  status: 'queued',
  error: null,
  attempts: 0,
  next_at: new Date(),
  claim: '',
});

/** Keeps exports, so that they go on after a restart. */
export class ExportStore {
  constructor(private readonly knex: Knex) {}

  /** Adds those whose event has none yet. */
  async add(items: NewExport[]): Promise<void> {
    const createdAt = new Date();
    for (const item of items) {
      await this.knex(TABLE)
        .insert({
          id: randomUUID(),
          event_id: item.eventId,
          device_id: item.deviceId,
          kind: item.kind,
          start_at: item.start,
          end_at: item.end,
          ...destinationColumns(item),
          ...queued(),
          files: '[]',
          created_by: item.createdBy,
          created_at: createdAt,
        })
        .onConflict('event_id')
        .ignore();
    }
  }

  async get(id: string): Promise<StoredExport | undefined> {
    const row = await this.knex(TABLE).where({ id }).first();
    return row && toExport(row);
  }

  async listByEvents(eventIds: string[]): Promise<StoredExport[]> {
    const rows = await this.knex(TABLE).whereIn('event_id', eventIds);
    return rows.map(toExport);
  }

  /** The last ones that were asked for, and of those, the latest recordings first. */
  async listLatest(count: number): Promise<StoredExport[]> {
    const rows = await this.knex(TABLE)
      .orderBy('created_at', 'desc')
      .orderBy('start_at', 'desc')
      .limit(count);
    return rows.map(toExport);
  }

  /**
   * Runs one again that isn't running now. With `to`, someone asked for it anew, maybe for
   * another place, so none of its files count.
   *
   * @returns Whether it does, as someone else may have done this just now.
   */
  async restart(item: StoredExport, to?: NewExport): Promise<boolean> {
    const count = await this.knex(TABLE)
      .where({ id: item.id, status: item.status, claim: item.claim })
      .update({
        ...queued(),
        ...(to && {
          ...destinationColumns(to),
          files: '[]',
          created_by: to.createdBy,
          created_at: new Date(),
        }),
      });
    return count > 0;
  }

  /** While it waits, call this more often than once a minute. */
  async setImport(id: string, { status, error }: ImportState): Promise<void> {
    await this.knex(TABLE)
      .where({ id })
      .update({
        import_status: status,
        import_error: error ?? null,
        import_until: status === 'waiting' ? this.lease() : null,
      });
  }

  /** Takes the next one that is due, or that a backend which is gone was running. */
  async claim(): Promise<StoredExport | undefined> {
    for (;;) {
      const now = new Date();
      // While one runs, `next_at` is when its backend counts as gone.
      const row = await this.knex(TABLE)
        .whereIn('status', ['queued', 'running'])
        .where('next_at', '<=', now)
        .orderBy('next_at')
        .first();
      if (!row) {
        return undefined;
      }
      const claim = randomUUID();
      const count = await this.knex(TABLE)
        .where({ id: row.id, status: row.status, claim: row.claim })
        .where('next_at', '<=', now)
        .update({ status: 'running', claim, next_at: this.lease() });
      if (count) {
        return toExport({ ...row, status: 'running', claim });
      }
    }
  }

  /**
   * Changes one that was claimed.
   *
   * @returns Whether it still is. If not, another backend runs it now.
   */
  async update(item: StoredExport, change: Change = {}): Promise<boolean> {
    const { files, nextAt, ...rest } = change;
    const count = await this.knex(TABLE)
      .where({ id: item.id, status: 'running', claim: item.claim })
      .update({
        next_at: nextAt ?? this.lease(),
        ...rest,
        ...(files && { files: JSON.stringify(files) }),
      });
    return count > 0;
  }

  private lease() {
    return new Date(Date.now() + LEASE_MS);
  }
}

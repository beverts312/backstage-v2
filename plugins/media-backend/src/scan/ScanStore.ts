import { DatabaseService } from '@backstage/backend-plugin-api';
import {
  MediaAssetType,
  MediaScan,
  MediaScanFile,
} from '@beverts312/backstage-plugin-media-common';
import { randomUUID } from 'crypto';
import { Knex } from 'knex';
import { openDatabase } from '../database';

const SCANS = 'media_scans';
const FILES = 'media_scan_files';
/** SQLite has a limit for the values in one statement. */
const CHUNK = 100;

/** A scan, and where to go on with it. */
export interface SavedScan extends MediaScan {
  pageToken?: string;
}

/** Remembers scans, how far they are, and what they found. */
export class ScanStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<ScanStore> {
    return new ScanStore(await openDatabase(database));
  }

  /**
   * Adds a scan, in place of those of the same place that are over. If one is running
   * there, gives that instead.
   */
  async start(options: {
    bucket: string;
    folder: string;
    startedBy: string;
  }): Promise<{ scan: SavedScan; isNew: boolean }> {
    const { bucket, folder, startedBy } = options;
    const place = { bucket_ref: bucket, folder };
    const id = randomUUID();
    const now = new Date();
    const isNew = await this.knex.transaction(async tx => {
      const added = await tx(SCANS)
        .insert({
          ...{ id, ...place, state: 'running', started_by: startedBy },
          ...{ started_at: now, heartbeat_at: now },
        })
        .onConflict()
        .ignore()
        .returning('id');
      if (!added.length) {
        return false;
      }
      const old = await tx(SCANS).where(place).whereNot({ id }).pluck('id');
      await deleteScans(tx, old);
      return true;
    });
    const row = await this.select()
      .where(isNew ? { id } : { ...place, state: 'running' })
      .first();
    // The one that was running can have ended just now.
    return row ? { scan: toScan(row), isNew } : this.start(options);
  }

  async get(id: string): Promise<SavedScan | undefined> {
    const row = await this.select().where({ id }).first();
    return row && toScan(row);
  }

  /** The newest first. */
  async list(limit: number): Promise<SavedScan[]> {
    const rows = await this.select()
      .orderBy([
        { column: 'started_at', order: 'desc' },
        { column: 'id', order: 'asc' },
      ])
      .limit(limit);
    return rows.map(toScan);
  }

  /**
   * Saves what a page had. Gives false, and saves nothing, if the scan isn't running any
   * more, or something else has gone on with it from the same place.
   */
  async savePage(
    id: string,
    page: {
      /** The token that the page was asked with. */
      token?: string;
      nextToken?: string;
      seen: number;
      files: MediaScanFile[];
    },
  ): Promise<boolean> {
    const { token, nextToken, seen, files } = page;
    return this.knex.transaction(async tx => {
      const updated = await tx(SCANS)
        .where({ id, state: 'running', page_token: token ?? null })
        .update({
          page_token: nextToken ?? null,
          files_seen: tx.raw('files_seen + ?', [seen]),
          heartbeat_at: new Date(),
          ...(nextToken === undefined && {
            state: 'done',
            finished_at: new Date(),
          }),
        });
      if (!updated) {
        return false;
      }
      for (let i = 0; i < files.length; i += CHUNK) {
        await tx(FILES)
          .insert(
            files.slice(i, i + CHUNK).map(file => ({
              ...{ scan_id: id, path: file.path, type: file.type },
              ...{ size: file.size, updated_at: new Date(file.updated) },
            })),
          )
          .onConflict(['scan_id', 'path'])
          .ignore();
      }
      return true;
    });
  }

  /** Ends a scan, if it is running. */
  async end(
    id: string,
    state: 'failed' | 'stopped',
    reason?: string,
  ): Promise<void> {
    await this.knex(SCANS)
      .where({ id, state: 'running' })
      .update({ state, reason: reason ?? null, finished_at: new Date() });
  }

  async beat(id: string): Promise<void> {
    await this.knex(SCANS)
      .where({ id, state: 'running' })
      .update({ heartbeat_at: new Date() });
  }

  /** Takes over the running scans without a heartbeat since then. Nobody else gets them too. */
  async claimStale(before: Date): Promise<SavedScan[]> {
    const ids = await this.knex(SCANS)
      .where({ state: 'running' })
      .where('heartbeat_at', '<', before)
      .pluck('id');
    const claimed: SavedScan[] = [];
    for (const id of ids) {
      const updated = await this.knex(SCANS)
        .where({ id, state: 'running' })
        .where('heartbeat_at', '<', before)
        .update({ heartbeat_at: new Date() });
      const scan = updated ? await this.get(id) : undefined;
      if (scan) {
        claimed.push(scan);
      }
    }
    return claimed;
  }

  /** In the order of their paths. */
  async listFiles(
    id: string,
    options: {
      after?: string;
      limit: number;
      type?: MediaAssetType;
      search?: string;
    },
  ): Promise<MediaScanFile[]> {
    const { after, limit, type, search } = options;
    const query = this.knex(FILES)
      .where({ scan_id: id, ...(type && { type }) })
      .orderBy('path')
      .limit(limit);
    if (after !== undefined) {
      query.where('path', '>', after);
    }
    if (search) {
      const text = search.toLowerCase().replace(/[!%_]/g, '!$&');
      query.whereRaw("lower(path) like ? escape '!'", [`%${text}%`]);
    }
    return (await query).map(row => ({
      path: row.path,
      type: row.type,
      size: Number(row.size),
      updated: new Date(row.updated_at).toISOString(),
    }));
  }

  /** Takes files out of all scans of a bucket, as they have an asset now. */
  async forget(bucket: string, paths: string[]): Promise<void> {
    for (let i = 0; i < paths.length; i += CHUNK) {
      await this.knex(FILES)
        .whereIn('path', paths.slice(i, i + CHUNK))
        .whereIn(
          'scan_id',
          this.knex(SCANS).where({ bucket_ref: bucket }).select('id'),
        )
        .delete();
    }
  }

  /** Deletes scans that started before then, and aren't running. */
  async prune(before: Date): Promise<void> {
    const ids = await this.knex(SCANS)
      .whereNot({ state: 'running' })
      .where('started_at', '<', before)
      .pluck('id');
    await this.knex.transaction(tx => deleteScans(tx, ids));
  }

  private select() {
    return this.knex(SCANS).select(
      `${SCANS}.*`,
      this.knex(FILES)
        .count('*')
        .where('scan_id', this.knex.ref(`${SCANS}.id`))
        .as('found'),
    );
  }
}

async function deleteScans(tx: Knex, ids: string[]) {
  for (const id of ids) {
    await tx(FILES).where({ scan_id: id }).delete();
    await tx(SCANS).where({ id }).delete();
  }
}

function toScan(row: any): SavedScan {
  return {
    id: row.id,
    bucket: row.bucket_ref,
    folder: row.folder,
    state: row.state,
    startedBy: row.started_by,
    startedAt: new Date(row.started_at).toISOString(),
    seen: Number(row.files_seen),
    found: Number(row.found),
    ...(row.finished_at && {
      finishedAt: new Date(row.finished_at).toISOString(),
    }),
    ...(row.reason && { reason: row.reason }),
    ...(row.page_token !== null && { pageToken: row.page_token }),
  };
}

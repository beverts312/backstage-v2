import { DatabaseService } from '@backstage/backend-plugin-api';
import {
  MediaImportJob,
  MediaImportJobFile,
  MediaImportJobRequest,
  MediaImportJobRequestFile,
} from '@beverts312/backstage-plugin-media-common';
import { randomUUID } from 'crypto';
import { Knex } from 'knex';
import { openDatabase } from '../database';

const JOBS = 'media_import_jobs';
const FILES = 'media_import_job_files';
/** SQLite has a limit for the values in one statement. */
const CHUNK = 100;

/** What all files of an import have in common. */
export type ImportJobOptions = Pick<
  MediaImportJobRequest,
  'details' | 'relatedTo' | 'sharing' | 'workflows'
>;

/** A file that is still to import. */
export interface PendingFile extends MediaImportJobRequestFile {
  position: number;
}

/** Remembers imports of many files, and what became of each. */
export class ImportJobStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<ImportJobStore> {
    return new ImportJobStore(await openDatabase(database));
  }

  /**
   * Adds an import, without files that another one still has to import. Gives undefined if
   * there are no others.
   */
  async start(
    request: MediaImportJobRequest,
    startedBy: string,
  ): Promise<MediaImportJob | undefined> {
    const { bucket, files, details, relatedTo, sharing, workflows } = request;
    const options: ImportJobOptions = {
      ...{ details, relatedTo, sharing, workflows },
    };
    const id = randomUUID();
    const now = new Date();
    const isAdded = await this.knex.transaction(async tx => {
      await tx(JOBS).insert({
        ...{ id, bucket_ref: bucket, state: 'running', started_by: startedBy },
        ...{ started_at: now, heartbeat_at: now },
        options: JSON.stringify(options),
      });
      const rows = files.map(({ path, ...fields }, position) => ({
        ...{ job_id: id, position, bucket_ref: bucket, path, state: 'pending' },
        fields: JSON.stringify(fields),
      }));
      for (let i = 0; i < rows.length; i += CHUNK) {
        await tx(FILES)
          .insert(rows.slice(i, i + CHUNK))
          .onConflict()
          .ignore();
      }
      if (await tx(FILES).where({ job_id: id }).first()) {
        return true;
      }
      await tx(JOBS).where({ id }).delete();
      return false;
    });
    return isAdded ? this.get(id) : undefined;
  }

  async get(id: string): Promise<MediaImportJob | undefined> {
    const row = await this.select().where({ id }).first();
    return row && toJob(row);
  }

  /** Those of a user, the newest first. */
  async list(startedBy: string, limit: number): Promise<MediaImportJob[]> {
    const rows = await this.select()
      .where({ started_by: startedBy })
      .orderBy([
        { column: 'started_at', order: 'desc' },
        { column: 'id', order: 'asc' },
      ])
      .limit(limit);
    return rows.map(toJob);
  }

  async getOptions(id: string): Promise<ImportJobOptions> {
    const row = await this.knex(JOBS).where({ id }).first('options');
    return JSON.parse(row.options);
  }

  /** In the order that they are imported in. */
  async listFiles(
    id: string,
    options: {
      after?: number;
      limit: number;
      state?: MediaImportJobFile['state'];
    },
  ): Promise<Array<MediaImportJobFile & { position: number }>> {
    const { after = -1, limit, state } = options;
    const rows = await this.knex(FILES)
      .where({ job_id: id, ...(state && { state }) })
      .where('position', '>', after)
      .orderBy('position')
      .limit(limit);
    return rows.map(row => ({
      ...{ position: row.position, path: row.path, state: row.state },
      ...(row.entity_ref && { entityRef: row.entity_ref }),
      ...(row.message && { message: row.message }),
    }));
  }

  /**
   * The next file of a running import. Without one, ends the import: as stopped if someone
   * asked for that, or else as done.
   */
  async next(id: string): Promise<PendingFile | undefined> {
    const job = await this.knex(JOBS).where({ id, state: 'running' }).first();
    if (!job) {
      return undefined;
    }
    if (job.is_stopping) {
      await this.end(id, 'stopped');
      return undefined;
    }
    const row = await this.knex(FILES)
      .where({ job_id: id, state: 'pending' })
      .orderBy('position')
      .first();
    if (!row) {
      await this.end(id, 'done');
      return undefined;
    }
    return {
      ...JSON.parse(row.fields),
      ...{ path: row.path, position: row.position },
    };
  }

  async saveResult(
    id: string,
    position: number,
    result: { entityRef?: string } | { message: string },
  ): Promise<void> {
    await this.knex(FILES)
      .where({ job_id: id, position })
      .update(
        'message' in result
          ? { state: 'failed', message: result.message }
          : { state: 'imported', entity_ref: result.entityRef ?? null },
      );
    await this.beat(id);
  }

  /** Has a running import stop before its next file. */
  async stop(id: string): Promise<void> {
    await this.knex(JOBS)
      .where({ id, state: 'running' })
      .update({ is_stopping: true });
  }

  /** Ends an import, if it is running. Others can import what it has left. */
  private async end(id: string, state: 'done' | 'stopped'): Promise<void> {
    await this.knex.transaction(async tx => {
      const updated = await tx(JOBS)
        .where({ id, state: 'running' })
        .update({ state, is_stopping: false, finished_at: new Date() });
      if (updated) {
        await tx(FILES)
          .where({ job_id: id, state: 'pending' })
          .update({ state: 'skipped' });
      }
    });
  }

  async beat(id: string): Promise<void> {
    await this.knex(JOBS)
      .where({ id, state: 'running' })
      .update({ heartbeat_at: new Date() });
  }

  /** Takes over the running imports without a heartbeat since then. Nobody else gets them too. */
  async claimStale(before: Date): Promise<MediaImportJob[]> {
    const ids = await this.knex(JOBS)
      .where({ state: 'running' })
      .where('heartbeat_at', '<', before)
      .pluck('id');
    const claimed: MediaImportJob[] = [];
    for (const id of ids) {
      const updated = await this.knex(JOBS)
        .where({ id, state: 'running' })
        .where('heartbeat_at', '<', before)
        .update({ heartbeat_at: new Date() });
      const job = updated ? await this.get(id) : undefined;
      if (job) {
        claimed.push(job);
      }
    }
    return claimed;
  }

  /** Deletes imports that started before then, and aren't running. */
  async prune(before: Date): Promise<void> {
    await this.knex.transaction(async tx => {
      const ids = await tx(JOBS)
        .whereNot({ state: 'running' })
        .where('started_at', '<', before)
        .pluck('id');
      for (const id of ids) {
        await tx(FILES).where({ job_id: id }).delete();
        await tx(JOBS).where({ id }).delete();
      }
    });
  }

  private select() {
    const count = (name: string, where: object = {}) =>
      this.knex(FILES)
        .count('*')
        .where('job_id', this.knex.ref(`${JOBS}.id`))
        .where(where)
        .as(name);
    return this.knex(JOBS).select(
      `${JOBS}.*`,
      count('total'),
      count('imported', { state: 'imported' }),
      count('failed', { state: 'failed' }),
    );
  }
}

function toJob(row: any): MediaImportJob {
  return {
    ...{ id: row.id, bucket: row.bucket_ref, state: row.state },
    // SQLite has numbers.
    ...(Boolean(row.is_stopping) && { isStopping: true }),
    startedBy: row.started_by,
    startedAt: new Date(row.started_at).toISOString(),
    ...(row.finished_at && {
      finishedAt: new Date(row.finished_at).toISOString(),
    }),
    total: Number(row.total),
    imported: Number(row.imported),
    failed: Number(row.failed),
  };
}

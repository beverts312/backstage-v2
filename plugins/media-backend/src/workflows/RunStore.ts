import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { Knex } from 'knex';

const TABLE = 'media_runs';
/** Longer than any run. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** A run of a workflow for an asset. */
export interface Run {
  /** Random, so only the worker that got it knows it. */
  id: string;
  assetRef: string;
  /** The ID in `media.workflows`. */
  workflow: string;
  /** Of Temporal. */
  namespace: string;
  /** The workflow ID in Temporal. */
  temporalId: string;
  /** The entity ref of the user. */
  startedBy: string;
  startedAt: Date;
}

/** Remembers what each run is for, so that Temporal isn't trusted to say so. */
export class RunStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<RunStore> {
    const knex = await database.getClient();
    if (!database.migrations?.skip) {
      await knex.migrate.latest({
        directory: resolvePackagePath(
          '@beverts312/backstage-plugin-media-backend',
          'migrations',
        ),
      });
    }
    return new RunStore(knex);
  }

  /** Also forgets old ones. */
  async add(run: Run): Promise<void> {
    await this.knex(TABLE)
      .where('started_at', '<', new Date(Date.now() - KEEP_MS))
      .delete();
    await this.knex(TABLE).insert({
      id: run.id,
      asset_ref: run.assetRef,
      workflow: run.workflow,
      namespace: run.namespace,
      temporal_id: run.temporalId,
      started_by: run.startedBy,
      started_at: run.startedAt,
    });
  }

  async remove(id: string): Promise<void> {
    await this.knex(TABLE).where({ id }).delete();
  }

  async get(id: string): Promise<Run | undefined> {
    const row = await this.knex(TABLE).where({ id }).first();
    return row && toRun(row);
  }

  /** The newest first. */
  async list(limit: number): Promise<Run[]> {
    const rows = await this.knex(TABLE)
      .orderBy([
        { column: 'started_at', order: 'desc' },
        { column: 'id', order: 'asc' },
      ])
      .limit(limit);
    return rows.map(toRun);
  }
}

function toRun(row: any): Run {
  return {
    id: row.id,
    assetRef: row.asset_ref,
    workflow: row.workflow,
    namespace: row.namespace,
    temporalId: row.temporal_id,
    startedBy: row.started_by,
    startedAt: new Date(row.started_at),
  };
}

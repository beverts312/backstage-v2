import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { MediaWorkflowRun } from '@beverts312/backstage-plugin-media-common';
import { Knex } from 'knex';

const TABLE = 'media_runs';

export const MIGRATIONS_DIRECTORY = resolvePackagePath(
  '@beverts312/backstage-plugin-media-backend',
  'migrations',
);

/** How a run went, and Temporal's own ID of it. */
export type RunOutcome = MediaWorkflowRun & { runId: string };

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
  /** How it ended, once that is saved. */
  outcome?: RunOutcome;
}

/**
 * Remembers what each run is for, so that Temporal isn't trusted to say so, and how it
 * ended, as Temporal forgets that.
 */
export class RunStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<RunStore> {
    const knex = await database.getClient();
    if (!database.migrations?.skip) {
      await knex.migrate.latest({
        directory: MIGRATIONS_DIRECTORY,
      });
    }
    return new RunStore(knex);
  }

  async add(run: Run): Promise<void> {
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

  /** Saves how a run ended, if it has and that isn't saved yet. */
  async saveOutcome(id: string, outcome: RunOutcome): Promise<void> {
    const { state, runId, finishedAt, reason } = outcome;
    if (state !== 'done' && state !== 'failed') {
      return;
    }
    await this.knex(TABLE)
      .where({ id })
      .whereNull('state')
      .update({
        state,
        temporal_run_id: runId,
        finished_at: finishedAt ? new Date(finishedAt) : null,
        reason: reason ?? null,
      });
  }

  /** Those since a time for which it isn't saved how they ended. */
  async listUnsettled(since: Date): Promise<Run[]> {
    const rows = await this.knex(TABLE)
      .whereNull('state')
      .where('started_at', '>=', since);
    return rows.map(toRun);
  }

  /** The newest first, for one asset or for all. */
  async list(options: { limit: number; assetRef?: string }): Promise<Run[]> {
    const { limit, assetRef } = options;
    const rows = await this.knex(TABLE)
      .where(assetRef === undefined ? {} : { asset_ref: assetRef })
      .orderBy([
        { column: 'started_at', order: 'desc' },
        { column: 'id', order: 'asc' },
      ])
      .limit(limit);
    return rows.map(toRun);
  }
}

function toRun(row: any): Run {
  const startedAt = new Date(row.started_at);
  return {
    id: row.id,
    assetRef: row.asset_ref,
    workflow: row.workflow,
    namespace: row.namespace,
    temporalId: row.temporal_id,
    startedBy: row.started_by,
    startedAt,
    ...(row.state && {
      outcome: {
        state: row.state,
        runId: row.temporal_run_id,
        startedAt: startedAt.toISOString(),
        ...(row.finished_at && {
          finishedAt: new Date(row.finished_at).toISOString(),
        }),
        ...(row.reason && { reason: row.reason }),
      },
    }),
  };
}

import { DatabaseService } from '@backstage/backend-plugin-api';
import { Knex } from 'knex';
import { openDatabase } from '../database';

const TABLE = 'media_pending_runs';

/** A workflow that is still to start on a new asset. */
export interface PendingRun {
  assetRef: string;
  /** The ID in `media.workflows`. */
  workflow: string;
  /** The entity ref of the user who imported the file. */
  startedBy: string;
  createdAt: Date;
  /** Whether the user chose it, so it isn't an automatic one. */
  isChosen: boolean;
}

/** Remembers what to start on new assets, also while Backstage is stopped. */
export class PendingRunStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<PendingRunStore> {
    return new PendingRunStore(await openDatabase(database));
  }

  /** Replaces those of an earlier asset with the same name. */
  async add(runs: PendingRun[]): Promise<void> {
    if (!runs.length) {
      return;
    }
    await this.knex(TABLE)
      .insert(
        runs.map(run => ({
          asset_ref: run.assetRef,
          workflow: run.workflow,
          started_by: run.startedBy,
          created_at: run.createdAt,
          is_chosen: run.isChosen,
        })),
      )
      .onConflict(['asset_ref', 'workflow'])
      .merge();
  }

  /** All of them, the oldest first. */
  async list(): Promise<PendingRun[]> {
    const rows = await this.knex(TABLE).orderBy([
      'created_at',
      'asset_ref',
      'workflow',
    ]);
    return rows.map(row => ({
      assetRef: row.asset_ref,
      workflow: row.workflow,
      startedBy: row.started_by,
      createdAt: new Date(row.created_at),
      isChosen: Boolean(row.is_chosen),
    }));
  }

  async remove({ assetRef, workflow }: PendingRun): Promise<void> {
    await this.knex(TABLE).where({ asset_ref: assetRef, workflow }).delete();
  }
}

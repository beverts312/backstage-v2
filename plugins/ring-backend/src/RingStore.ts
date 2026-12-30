import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import {
  RingDetection,
  RingEvent,
} from '@beverts312/backstage-plugin-ring-common';
import {
  RingLinkStore,
  RingUnclaimedLink,
} from '@beverts312/backstage-plugin-ring-node';
import { Knex } from 'knex';
import { ExportStore } from './exports/ExportStore';

export const MIGRATIONS_DIRECTORY = resolvePackagePath(
  '@beverts312/backstage-plugin-ring-backend',
  'migrations',
);

const LINK = 'ring_link';
const UNCLAIMED = 'ring_unclaimed_links';
const WEBHOOKS = 'ring_webhooks';
const DETECTIONS = 'ring_detections';

const DAY_MS = 24 * 3600_000;
export const UNCLAIMED_MS = 10 * 60_000;
/** Ring sends webhooks again for an hour, and on request for 3 days. */
export const WEBHOOK_MS = 7 * DAY_MS;
/** The longest that Ring keeps recordings. */
const DETECTION_MS = 180 * DAY_MS;

interface UnclaimedRow {
  account_id: string;
  sealed: string;
  received_at: Date;
}

const ago = (ms: number) => new Date(Date.now() - ms);

/** Keeps the link to Ring, and what Ring sent. The tokens in it are encrypted already. */
export class RingStore implements RingLinkStore {
  readonly exports: ExportStore;

  private constructor(private readonly knex: Knex) {
    this.exports = new ExportStore(knex);
  }

  static async create(database: DatabaseService): Promise<RingStore> {
    const knex = await database.getClient();
    if (!database.migrations?.skip) {
      await knex.migrate.latest({ directory: MIGRATIONS_DIRECTORY });
    }
    return new RingStore(knex);
  }

  async read(): Promise<string | undefined> {
    const row = await this.knex(LINK).where({ id: 1 }).first();
    return row?.sealed ?? undefined;
  }

  async update(
    change: (stored: string | undefined) => Promise<string | undefined>,
  ): Promise<void> {
    await this.knex.transaction(async tx => {
      // SQLite has no such lock, but does one transaction at a time.
      const row = await tx(LINK).where({ id: 1 }).forUpdate().first();
      const sealed = await change(row.sealed ?? undefined);
      await tx(LINK)
        .where({ id: 1 })
        .update({ sealed: sealed ?? null });
    });
  }

  /** Keeps only the last one of an account. */
  async addUnclaimed({ accountId, sealed }: RingUnclaimedLink): Promise<void> {
    await this.knex<UnclaimedRow>(UNCLAIMED)
      .insert({ account_id: accountId, sealed, received_at: new Date() })
      .onConflict('account_id')
      .merge();
  }

  async listUnclaimed(): Promise<RingUnclaimedLink[]> {
    const rows = await this.knex<UnclaimedRow>(UNCLAIMED).where(
      'received_at',
      '>',
      ago(UNCLAIMED_MS),
    );
    return rows.map(({ account_id: accountId, sealed }) => ({
      accountId,
      sealed,
    }));
  }

  /** Without `only`, those of every account. */
  async deleteUnclaimed(only?: {
    accountId: string;
    before?: Date;
  }): Promise<void> {
    const query = this.knex<UnclaimedRow>(UNCLAIMED).delete();
    if (only) {
      query.where({ account_id: only.accountId });
    }
    if (only?.before) {
      query.where('received_at', '<=', only.before);
    }
    await query;
  }

  /** Returns whether the webhook is a new one. Also keeps what it says was seen. */
  async addWebhook(requestId: string, event: RingEvent): Promise<boolean> {
    return this.knex.transaction(async tx => {
      const added = await tx(WEBHOOKS)
        .insert({ request_id: requestId, received_at: new Date() })
        .onConflict('request_id')
        .ignore()
        .returning('request_id');
      if (added.length && event.type === 'motion') {
        const { deviceId, at, detection } = event;
        await tx(DETECTIONS)
          .insert({ device_id: deviceId, at: new Date(at), detection })
          .onConflict(['device_id', 'at', 'detection'])
          .ignore();
      }
      return added.length > 0;
    });
  }

  /** What was seen at these devices, the first one first. */
  async listDetections(filter: {
    deviceIds: string[];
    from: Date;
    to: Date;
  }): Promise<Array<{ deviceId: string; at: Date; detection: RingDetection }>> {
    const rows = await this.knex(DETECTIONS)
      .whereIn('device_id', filter.deviceIds)
      .whereBetween('at', [filter.from, filter.to])
      .orderBy('at');
    return rows.map(({ device_id: deviceId, at, detection }) => ({
      deviceId,
      // SQLite gives a number.
      at: new Date(at),
      detection,
    }));
  }

  /** They are of no use without the link that they came with. */
  async deleteDetections(): Promise<void> {
    await this.knex(DETECTIONS).delete();
  }

  async deleteOld(): Promise<void> {
    for (const [table, column, ms] of [
      [UNCLAIMED, 'received_at', UNCLAIMED_MS],
      [WEBHOOKS, 'received_at', WEBHOOK_MS],
      [DETECTIONS, 'at', DETECTION_MS],
    ] as const) {
      await this.knex(table).where(column, '<=', ago(ms)).delete();
    }
  }
}

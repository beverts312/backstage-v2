import {
  DatabaseService,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { Position } from '@beverts312/backstage-plugin-maps-common';
import { createHash } from 'node:crypto';
import { Knex } from 'knex';

const TABLE = 'positions';

/** Google allows 30 days. This leaves time for when the backend is down for a while. */
const MAX_AGE_MS = 28 * 24 * 60 * 60 * 1000;

/** SQLite allows a limited number of values in a query. */
const BATCH = 500;

export const MIGRATIONS_DIRECTORY = resolvePackagePath(
  '@beverts312/backstage-plugin-maps-backend',
  'migrations',
);

interface Row {
  address_hash: string;
  latitude: number | null;
  longitude: number | null;
  precision: Position['precision'] | null;
  created_at: Date;
}

const hash = (address: string) =>
  createHash('sha256').update(address).digest('hex');

const oldest = () => new Date(Date.now() - MAX_AGE_MS);

/** Keeps where addresses are, for as long as Google allows. */
export class PositionStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<PositionStore> {
    const knex = await database.getClient();
    if (!database.migrations?.skip) {
      await knex.migrate.latest({ directory: MIGRATIONS_DIRECTORY });
    }
    return new PositionStore(knex);
  }

  /** By address. `undefined` is one that Google didn't find, and unknown ones are left out. */
  async get(addresses: string[]): Promise<Map<string, Position | undefined>> {
    const byHash = new Map(addresses.map(address => [hash(address), address]));
    const hashes = [...byHash.keys()];
    const found = new Map<string, Position | undefined>();
    for (let i = 0; i < hashes.length; i += BATCH) {
      const rows = await this.knex<Row>(TABLE)
        .whereIn('address_hash', hashes.slice(i, i + BATCH))
        .where('created_at', '>', oldest());
      for (const { address_hash, latitude, longitude, precision } of rows) {
        found.set(
          byHash.get(address_hash)!,
          latitude === null || longitude === null || precision === null
            ? undefined
            : { latitude, longitude, precision },
        );
      }
    }
    return found;
  }

  async set(address: string, position: Position | undefined): Promise<void> {
    await this.knex<Row>(TABLE)
      .insert({
        address_hash: hash(address),
        latitude: position?.latitude ?? null,
        longitude: position?.longitude ?? null,
        precision: position?.precision ?? null,
        created_at: new Date(),
      })
      .onConflict('address_hash')
      .merge();
  }

  async deleteOld(): Promise<void> {
    await this.knex<Row>(TABLE).where('created_at', '<=', oldest()).delete();
  }
}

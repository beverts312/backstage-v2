import {
  DatabaseService,
  isDatabaseConflictError,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { ConflictError } from '@backstage/errors';
import { PlaceLayout } from '@beverts312/backstage-plugin-places-common';
import { Knex } from 'knex';

const TABLE = 'place_layouts';

export const MIGRATIONS_DIRECTORY = resolvePackagePath(
  '@beverts312/backstage-plugin-places-backend',
  'migrations',
);

interface Row {
  place_ref: string;
  version: number;
  layout: string;
  updated_by: string;
  updated_at: Date;
}

/** The layout of a place, by its full ref. */
export interface VersionedLayout {
  placeRef: string;
  /** Goes up with each change. 0 is that of a place that has no layout yet. */
  version: number;
  layout: PlaceLayout;
}

const toLayout = (row: Row): VersionedLayout => ({
  placeRef: row.place_ref,
  version: row.version,
  layout: JSON.parse(row.layout),
});

/** Keeps the layouts of places. Does not check permissions or validate them. */
export class LayoutStore {
  private constructor(private readonly knex: Knex) {}

  static async create(database: DatabaseService): Promise<LayoutStore> {
    const knex = await database.getClient();
    if (!database.migrations?.skip) {
      await knex.migrate.latest({ directory: MIGRATIONS_DIRECTORY });
    }
    return new LayoutStore(knex);
  }

  /** Leaves out places that have none. */
  async get(placeRefs: string[]): Promise<VersionedLayout[]> {
    const rows = await this.knex<Row>(TABLE).whereIn('place_ref', placeRefs);
    return rows.map(toLayout);
  }

  /**
   * Saves all of them or none.
   *
   * @param changes - Each with the version that it is a change of.
   * @returns The same, with their new versions.
   * @throws ConflictError if one has another version by now.
   */
  async save(
    changes: VersionedLayout[],
    user: string,
  ): Promise<VersionedLayout[]> {
    // Always in the same order, so that two saves can't wait for each other.
    const sorted = [...changes].sort((a, b) =>
      a.placeRef < b.placeRef ? -1 : 1,
    );
    return this.knex.transaction(async tx => {
      for (const change of sorted) {
        await write(tx, change, user);
      }
      return changes.map(change => ({
        ...change,
        version: change.version + 1,
      }));
    });
  }

  /** Forgets where something was in every place but `placeRef`. */
  async removeItem(
    itemRef: string,
    placeRef: string | undefined,
    user: string,
  ): Promise<void> {
    // Rarely done, and there are not that many places.
    const rows = await this.knex<Row>(TABLE).select();
    const changes = rows
      .map(toLayout)
      .filter(
        stored =>
          stored.placeRef !== placeRef &&
          stored.layout.items?.some(({ ref }) => ref === itemRef),
      )
      .map(({ layout, ...stored }) => ({
        ...stored,
        layout: {
          ...layout,
          items: layout.items?.filter(({ ref }) => ref !== itemRef),
        },
      }));
    if (changes.length) {
      await this.save(changes, user);
    }
  }
}

async function write(
  tx: Knex,
  { placeRef, version, layout }: VersionedLayout,
  user: string,
) {
  const row = {
    version: version + 1,
    layout: JSON.stringify(layout),
    updated_by: user,
    updated_at: new Date(),
  };
  let isSaved: boolean;
  if (version === 0) {
    try {
      await tx<Row>(TABLE).insert({ place_ref: placeRef, ...row });
      isSaved = true;
    } catch (error) {
      if (!isDatabaseConflictError(error)) {
        throw error;
      }
      isSaved = false;
    }
  } else {
    const count = await tx<Row>(TABLE)
      .where({ place_ref: placeRef, version })
      .update(row);
    isSaved = count === 1;
  }
  if (!isSaved) {
    throw new ConflictError(
      `Someone else changed the layout of ${placeRef} in the meantime`,
    );
  }
}

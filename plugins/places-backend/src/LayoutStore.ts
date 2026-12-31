import {
  DatabaseService,
  isDatabaseConflictError,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { ConflictError } from '@backstage/errors';
import { PlaceLayout } from '@beverts312/backstage-plugin-places-common';
import { Knex } from 'knex';

const TABLE = 'place_layouts';
const SAVES = 'layout_saves';
const VERSIONS = 'layout_versions';

export const MIGRATIONS_DIRECTORY = resolvePackagePath(
  '@beverts312/backstage-plugin-places-backend',
  'migrations',
);

interface Row {
  place_ref: string;
  version: number;
  /** `null` if it was removed. */
  layout: string | null;
  updated_by: string;
  updated_at: Date;
}

interface SaveRow {
  id: number;
  kind: SaveKind;
  restored_from: number | null;
  saved_by: string;
  saved_at: Date | string | number;
}

type VersionRow = Pick<Row, 'place_ref' | 'version' | 'layout'> & {
  save_id: number;
};

/** The layout of a place, by its full ref. */
export interface VersionedLayout {
  placeRef: string;
  /** Goes up with each change. 0 is that of a place that has no layout yet. */
  version: number;
  layout: PlaceLayout;
}

/** `first` is what was there before there was a history. */
type SaveKind = 'first' | 'save' | 'move' | 'restore';

/** A change to the layouts of one or more places at once. */
export interface LayoutSave {
  id: number;
  kind: SaveKind;
  /** The ID of the save whose layouts were restored. */
  restoredFrom?: number;
  savedBy: string;
  savedAt: Date;
  /** Only those that were asked for. */
  placeRefs: string[];
}

/** Without a layout, that of the place is removed. */
type Change = Omit<VersionedLayout, 'layout'> & { layout?: PlaceLayout };

const toLayouts = (
  rows: Pick<Row, 'place_ref' | 'version' | 'layout'>[],
): VersionedLayout[] =>
  rows.flatMap(({ place_ref: placeRef, version, layout }) =>
    layout === null ? [] : [{ placeRef, version, layout: JSON.parse(layout) }],
  );

/**
 * Keeps the layouts of places, and all versions of them. Does not check
 * permissions or validate them.
 */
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
    return toLayouts(
      await this.knex<Row>(TABLE).whereIn('place_ref', placeRefs),
    );
  }

  /**
   * Saves all of them or none.
   *
   * @param changes - Each with the version that it is a change of.
   * @returns The same places, with their new versions.
   * @throws ConflictError if one has another version by now.
   */
  async save(
    changes: Change[],
    user: string,
    how: { kind: SaveKind; restoredFrom?: number } = { kind: 'save' },
  ): Promise<{ placeRef: string; version: number }[]> {
    if (!changes.length) {
      return [];
    }
    // Always in the same order, so that two saves can't wait for each other.
    const sorted = [...changes].sort((a, b) =>
      a.placeRef < b.placeRef ? -1 : 1,
    );
    const now = new Date();
    return this.knex.transaction(async tx => {
      const written: Omit<VersionRow, 'save_id'>[] = [];
      for (const change of sorted) {
        written.push(await write(tx, change, user, now));
      }
      // After the places are locked, so that later versions have later saves.
      const [{ id }] = await tx<SaveRow>(SAVES)
        .insert({
          kind: how.kind,
          restored_from: how.restoredFrom ?? null,
          saved_by: user,
          saved_at: now,
        })
        .returning('id');
      await tx.batchInsert(
        VERSIONS,
        written.map(row => ({ ...row, save_id: id })),
        100,
      );
      const versions = new Map(
        written.map(({ place_ref, version }) => [place_ref, version]),
      );
      return changes.map(({ placeRef }) => ({
        placeRef,
        version: versions.get(placeRef)!,
      }));
    });
  }

  /** Forgets where things were in every place but the one that each is in now. */
  async removeMoved(
    placements: ReadonlyMap<string, string | undefined>,
    user: string,
  ): Promise<void> {
    const isMoved = (itemRef: string, placeRef: string) =>
      placements.has(itemRef) && placements.get(itemRef) !== placeRef;
    // Rarely done, and there are not that many places.
    const changes = toLayouts(await this.knex<Row>(TABLE).select())
      .filter(({ layout, placeRef }) =>
        layout.items?.some(({ ref }) => isMoved(ref, placeRef)),
      )
      .map(({ layout, ...stored }) => ({
        ...stored,
        layout: {
          ...layout,
          items: layout.items?.filter(
            ({ ref }) => !isMoved(ref, stored.placeRef),
          ),
        },
      }));
    await this.save(changes, user, { kind: 'move' });
  }

  /** The saves that changed any of the places, the newest first. */
  async getSaves(
    placeRefs: string[],
    options: { id?: number; before?: number; limit: number },
  ): Promise<LayoutSave[]> {
    const { id, before, limit } = options;
    const query = this.knex<SaveRow>(SAVES)
      .whereIn(
        'id',
        this.knex<VersionRow>(VERSIONS)
          .select('save_id')
          .whereIn('place_ref', placeRefs),
      )
      .orderBy('id', 'desc')
      .limit(limit);
    if (id !== undefined) {
      query.where({ id });
    }
    if (before !== undefined) {
      query.where('id', '<', before);
    }
    const saves = await query;
    const versions = await this.knex<VersionRow>(VERSIONS)
      .select('save_id', 'place_ref')
      .whereIn(
        'save_id',
        saves.map(save => save.id),
      )
      .whereIn('place_ref', placeRefs)
      .orderBy('place_ref');
    return saves.map(save => ({
      id: save.id,
      kind: save.kind,
      ...(save.restored_from !== null && { restoredFrom: save.restored_from }),
      savedBy: save.saved_by,
      savedAt: new Date(save.saved_at),
      placeRefs: versions
        .filter(({ save_id }) => save_id === save.id)
        .map(({ place_ref }) => place_ref),
    }));
  }

  /** What the layouts were right after a save. */
  async getAt(placeRefs: string[], saveId: number): Promise<VersionedLayout[]> {
    const latest = this.knex<VersionRow>(VERSIONS)
      .select('place_ref')
      .max('version as version')
      .whereIn('place_ref', placeRefs)
      .where('save_id', '<=', saveId)
      .groupBy('place_ref')
      .as('latest');
    return toLayouts(
      await this.knex(VERSIONS)
        .join(latest, join =>
          join
            .on('latest.place_ref', `${VERSIONS}.place_ref`)
            .andOn('latest.version', `${VERSIONS}.version`),
        )
        .select(
          `${VERSIONS}.place_ref`,
          `${VERSIONS}.version`,
          `${VERSIONS}.layout`,
        ),
    );
  }

  /**
   * Makes the layouts what they were right after a save, as a new save. Places
   * that had none then have none again.
   *
   * @returns Those that changed.
   */
  async restore(placeRefs: string[], saveId: number, user: string) {
    const byRef = (layouts: VersionedLayout[]) =>
      new Map(layouts.map(stored => [stored.placeRef, stored]));
    const then = byRef(await this.getAt(placeRefs, saveId));
    const now = byRef(await this.get(placeRefs));
    const changes = placeRefs.flatMap((placeRef): Change[] => {
      const layout = then.get(placeRef)?.layout;
      const current = now.get(placeRef);
      return JSON.stringify(layout) === JSON.stringify(current?.layout)
        ? []
        : [{ placeRef, version: current?.version ?? 0, layout }];
    });
    return this.save(changes, user, { kind: 'restore', restoredFrom: saveId });
  }
}

async function write(
  tx: Knex,
  { placeRef, version, layout }: Change,
  user: string,
  now: Date,
) {
  const stored = await tx<Row>(TABLE).where({ place_ref: placeRef }).first();
  // One that was removed is as if it was never there, but its versions go on.
  const current = stored && stored.layout !== null ? stored.version : 0;
  const row = {
    version: (stored?.version ?? 0) + 1,
    layout: layout ? JSON.stringify(layout) : null,
    updated_by: user,
    updated_at: now,
  };
  let isSaved = false;
  if (current === version && stored) {
    const count = await tx<Row>(TABLE)
      .where({ place_ref: placeRef, version: stored.version })
      .update(row);
    isSaved = count === 1;
  } else if (current === version) {
    try {
      await tx<Row>(TABLE).insert({ place_ref: placeRef, ...row });
      isSaved = true;
    } catch (error) {
      if (!isDatabaseConflictError(error)) {
        throw error;
      }
    }
  }
  if (!isSaved) {
    throw new ConflictError(
      `Someone else changed the layout of ${placeRef} in the meantime`,
    );
  }
  return { place_ref: placeRef, version: row.version, layout: row.layout };
}

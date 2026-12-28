import { Knex } from 'knex';
import { SecurityEntity } from '../permissions';
import { batches } from './batches';

/** An entity as it is copied. */
export interface EntityRecord extends SecurityEntity {
  /** The `spec.type` and `spec.vendor`, in lower case. */
  type?: string;
  vendor?: string;
}

/** The entities of the catalog, and the members of its applications. */
export interface CatalogSnapshot {
  /** When reading it started. */
  startedAt: Date;
  entities: EntityRecord[];
  members: Array<{ applicationRef: string; entityRef: string }>;
}

type Pair = [entityRef: string, other: string];

/**
 * A copy of the catalog's entities, with their owners and the applications they
 * are in. Everything that is recorded about an entity refers to it here.
 */
export class EntityStore {
  constructor(private readonly knex: Knex) {}

  /**
   * The entities with the given refs, in the same order. An entity that isn't
   * known, or is gone from the catalog, is undefined.
   */
  async getEntities(
    entityRefs: string[],
  ): Promise<Array<SecurityEntity | undefined>> {
    const refs = entityRefs.map(ref => ref.toLowerCase());
    const rows: Array<{ entity_ref: string; owner_ref: string | null }> =
      await this.knex('security_entities as e')
        .leftJoin('security_entity_owners as o', 'o.entity_ref', 'e.entity_ref')
        .whereIn('e.entity_ref', [...new Set(refs)])
        .whereNull('e.removed_at')
        .orderBy('o.owner_ref')
        .select('e.entity_ref', 'o.owner_ref');

    const entities = new Map<string, SecurityEntity>();
    for (const row of rows) {
      const entity = entities.get(row.entity_ref) ?? {
        entityRef: row.entity_ref,
        ownerRefs: [],
      };
      if (row.owner_ref) {
        entity.ownerRefs.push(row.owner_ref);
      }
      entities.set(row.entity_ref, entity);
    }
    return refs.map(ref => entities.get(ref));
  }

  /** The refs of what an application is made of, without itself. */
  async getApplicationMembers(applicationRef: string): Promise<string[]> {
    const rows = await this.knex('security_application_members as m')
      .join('security_entities as e', 'e.entity_ref', 'm.entity_ref')
      .where('m.application_ref', applicationRef.toLowerCase())
      .whereNull('e.removed_at')
      .orderBy('m.entity_ref')
      .pluck('m.entity_ref');
    return rows;
  }

  /** Adds or updates one entity that was just read from the catalog. */
  async saveEntity(entity: EntityRecord): Promise<void> {
    const { entityRef, ownerRefs, type, vendor } = entity;
    await this.knex.transaction(async tx => {
      await tx('security_entities')
        .insert({
          entity_ref: entityRef,
          type: type ?? null,
          vendor: vendor ?? null,
          looked_up_at: new Date(),
          removed_at: null,
        })
        .onConflict('entity_ref')
        .merge();
      await syncPairs(tx, {
        table: 'security_entity_owners',
        columns: ['entity_ref', 'owner_ref'],
        wanted: ownerRefs.map(ownerRef => [entityRef, ownerRef]),
        isInScope: ref => ref === entityRef,
        only: entityRef,
      });
    });
  }

  /**
   * Makes the copy the same as the catalog. Entities that are gone are hidden,
   * with everything recorded about them, and come back if the catalog has them
   * again.
   */
  async applySnapshot(
    snapshot: CatalogSnapshot,
  ): Promise<{ added: number; removed: number }> {
    const { startedAt, entities, members } = snapshot;
    const seen = new Set(entities.map(entity => entity.entityRef));

    return this.knex.transaction(async tx => {
      const rows: Array<{
        entity_ref: string;
        type: string | null;
        vendor: string | null;
        looked_up_at: Date | string | number | null;
        removed_at: unknown;
      }> = await tx('security_entities').select(
        'entity_ref',
        'type',
        'vendor',
        'looked_up_at',
        'removed_at',
      );
      const known = new Set(rows.map(row => row.entity_ref));
      const added = [...seen].filter(ref => !known.has(ref));
      const returned = rows.filter(
        row => row.removed_at !== null && seen.has(row.entity_ref),
      );
      const removed = rows.filter(
        row =>
          row.removed_at === null &&
          !seen.has(row.entity_ref) &&
          // It may have been added to the catalog after this read of it began.
          !(row.looked_up_at && new Date(row.looked_up_at) >= startedAt),
      );

      for (const refs of batches(added)) {
        await tx('security_entities')
          .insert(refs.map(ref => ({ entity_ref: ref })))
          .onConflict('entity_ref')
          .ignore();
      }
      for (const batch of batches(returned.map(row => row.entity_ref))) {
        await tx('security_entities')
          .whereIn('entity_ref', batch)
          .update({ removed_at: null });
      }
      for (const batch of batches(removed.map(row => row.entity_ref))) {
        await tx('security_entities')
          .whereIn('entity_ref', batch)
          .update({ removed_at: new Date() });
      }

      const current = new Map(
        rows.map(row => [
          row.entity_ref,
          JSON.stringify([row.type, row.vendor]),
        ]),
      );
      const changed = new Map<string, string[]>();
      for (const { entityRef, type = null, vendor = null } of entities) {
        const key = JSON.stringify([type, vendor]);
        if (key !== (current.get(entityRef) ?? '[null,null]')) {
          changed.set(key, [...(changed.get(key) ?? []), entityRef]);
        }
      }
      for (const [key, refs] of changed) {
        const [type, vendor] = JSON.parse(key);
        for (const batch of batches(refs)) {
          await tx('security_entities')
            .whereIn('entity_ref', batch)
            .update({ type, vendor });
        }
      }

      const isInScope = (ref: string) => seen.has(ref);
      await syncPairs(tx, {
        table: 'security_entity_owners',
        columns: ['entity_ref', 'owner_ref'],
        wanted: entities.flatMap(entity =>
          entity.ownerRefs.map((owner): Pair => [entity.entityRef, owner]),
        ),
        isInScope,
      });
      await syncPairs(tx, {
        table: 'security_application_members',
        columns: ['application_ref', 'entity_ref'],
        wanted: members.map((m): Pair => [m.applicationRef, m.entityRef]),
        isInScope,
      });
      return { added: added.length, removed: removed.length };
    });
  }

  /**
   * Deletes entities that have been gone since before a time, with everything
   * recorded about them.
   */
  async deleteRemovedBefore(time: Date): Promise<number> {
    return this.knex('security_entities')
      .whereNotNull('removed_at')
      .where('removed_at', '<', time)
      .delete();
  }
}

/** Inserts and deletes the rows of a table of pairs that are different. */
async function syncPairs(
  tx: Knex.Transaction,
  options: {
    table: string;
    columns: [string, string];
    wanted: Pair[];
    /** Whether to touch rows with this value in the first column. */
    isInScope(first: string): boolean;
    /** Only read rows with this value in the first column. */
    only?: string;
  },
) {
  const { table, columns, wanted, isInScope, only } = options;
  const [first, second] = columns;
  const query = tx(table).select(columns);
  const rows: Array<Record<string, string>> = await (only
    ? query.where(first, only)
    : query);

  const key = (pair: Pair) => pair.join('\n');
  const existing = new Map(
    rows
      .filter(row => isInScope(row[first]))
      .map((row): [string, Pair] => {
        const pair: Pair = [row[first], row[second]];
        return [key(pair), pair];
      }),
  );
  const target = new Map(
    wanted.map((pair): [string, Pair] => [key(pair), pair]),
  );

  const gone = new Map<string, string[]>();
  for (const [k, [a, b]] of existing) {
    if (!target.has(k)) {
      gone.set(a, [...(gone.get(a) ?? []), b]);
    }
  }
  for (const [a, bs] of gone) {
    for (const batch of batches(bs)) {
      await tx(table).where(first, a).whereIn(second, batch).delete();
    }
  }
  const missing = [...target].filter(([k]) => !existing.has(k));
  for (const batch of batches(missing)) {
    await tx(table)
      .insert(batch.map(([, [a, b]]) => ({ [first]: a, [second]: b })))
      .onConflict(columns)
      .ignore();
  }
}

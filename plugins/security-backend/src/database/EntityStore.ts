import { Knex } from 'knex';
import { SecurityEntity } from '../permissions';

/** The catalog entities that have something recorded about them. */
export class EntityStore {
  constructor(private readonly knex: Knex) {}

  /**
   * The entities with the given refs, in the same order. An entity that isn't
   * known is undefined.
   */
  async getEntities(
    entityRefs: string[],
  ): Promise<Array<SecurityEntity | undefined>> {
    const refs = entityRefs.map(ref => ref.toLowerCase());
    const rows: Array<{ entity_ref: string; owner_ref: string | null }> =
      await this.knex('security_entities as e')
        .leftJoin('security_entity_owners as o', 'o.entity_ref', 'e.entity_ref')
        .whereIn('e.entity_ref', [...new Set(refs)])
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
}

import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { EntityStore } from './EntityStore';
import { applyDatabaseMigrations } from './migrations';

jest.setTimeout(60_000);

const SYSTEM = 'system:default/payments';
const API = 'component:default/payments-api';
const DB = 'resource:default/payments-db';
const SRE = 'group:default/sre';
const ALICE = 'user:default/alice';

describe('EntityStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function createStore(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    return new EntityStore(knex);
  }

  const snapshot = (
    owners: Record<string, string[]>,
    members: Array<[string, string]> = [],
    startedAt = new Date(),
  ) => ({
    startedAt,
    entities: Object.entries(owners).map(([entityRef, ownerRefs]) => ({
      entityRef,
      ownerRefs,
    })),
    members: members.map(([applicationRef, entityRef]) => ({
      applicationRef,
      entityRef,
    })),
  });

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    it('gets entities with their owners, in the order asked for', async () => {
      const store = await createStore(databaseId);
      await store.applySnapshot(snapshot({ [API]: [SRE, ALICE], [DB]: [] }));

      await expect(
        store.getEntities([
          DB,
          'component:default/unknown',
          'Component:default/Payments-API',
        ]),
      ).resolves.toEqual([
        { entityRef: DB, ownerRefs: [] },
        undefined,
        { entityRef: API, ownerRefs: [SRE, ALICE] },
      ]);
      await expect(store.getEntities([])).resolves.toEqual([]);
    });

    it('follows changes to owners and application members', async () => {
      const store = await createStore(databaseId);
      await expect(
        store.applySnapshot(
          snapshot({ [SYSTEM]: [], [API]: [SRE], [DB]: [SRE] }, [
            [SYSTEM, API],
            [SYSTEM, DB],
          ]),
        ),
      ).resolves.toEqual({ added: 3, removed: 0 });
      await expect(store.getApplicationMembers(SYSTEM)).resolves.toEqual([
        API,
        DB,
      ]);

      await expect(
        store.applySnapshot(
          snapshot({ [SYSTEM]: [], [API]: [ALICE], [DB]: [SRE] }, [
            [SYSTEM, API],
          ]),
        ),
      ).resolves.toEqual({ added: 0, removed: 0 });
      await expect(store.getEntities([API, DB])).resolves.toEqual([
        { entityRef: API, ownerRefs: [ALICE] },
        { entityRef: DB, ownerRefs: [SRE] },
      ]);
      await expect(store.getApplicationMembers(SYSTEM)).resolves.toEqual([API]);
    });

    it('hides entities that are gone, and brings them back', async () => {
      const store = await createStore(databaseId);
      const all = snapshot({ [SYSTEM]: [], [API]: [SRE] }, [[SYSTEM, API]]);
      await store.applySnapshot(all);

      await expect(
        store.applySnapshot(snapshot({ [SYSTEM]: [] })),
      ).resolves.toEqual({ added: 0, removed: 1 });
      await expect(store.getEntities([API])).resolves.toEqual([undefined]);
      await expect(store.getApplicationMembers(SYSTEM)).resolves.toEqual([]);

      await store.applySnapshot(all);
      await expect(store.getEntities([API])).resolves.toEqual([
        { entityRef: API, ownerRefs: [SRE] },
      ]);
      await expect(store.getApplicationMembers(SYSTEM)).resolves.toEqual([API]);
    });

    it('deletes only entities that have been gone long enough', async () => {
      const store = await createStore(databaseId);
      await store.applySnapshot(snapshot({ [API]: [SRE], [DB]: [SRE] }));
      await store.applySnapshot(snapshot({ [DB]: [SRE] }));

      const soon = new Date(Date.now() + 60_000);
      const before = new Date(Date.now() - 60_000);
      await expect(store.deleteRemovedBefore(before)).resolves.toBe(0);
      await expect(store.deleteRemovedBefore(soon)).resolves.toBe(1);
      await expect(store.getEntities([DB])).resolves.toEqual([
        { entityRef: DB, ownerRefs: [SRE] },
      ]);
      // As new, so nothing is left of the old one.
      await expect(
        store.applySnapshot(snapshot({ [API]: [], [DB]: [SRE] })),
      ).resolves.toEqual({ added: 1, removed: 0 });
      await expect(store.getEntities([API])).resolves.toEqual([
        { entityRef: API, ownerRefs: [] },
      ]);
    });

    it('saves one entity, which a refresh that began earlier leaves alone', async () => {
      const store = await createStore(databaseId);
      const earlier = new Date(Date.now() - 60_000);
      await store.saveEntity({ entityRef: API, ownerRefs: [SRE] });
      await store.saveEntity({ entityRef: API, ownerRefs: [ALICE] });

      await store.applySnapshot(snapshot({ [DB]: [] }, [], earlier));
      await expect(store.getEntities([API])).resolves.toEqual([
        { entityRef: API, ownerRefs: [ALICE] },
      ]);

      const later = new Date(Date.now() + 60_000);
      await store.applySnapshot(snapshot({ [DB]: [] }, [], later));
      await expect(store.getEntities([API])).resolves.toEqual([undefined]);

      await store.saveEntity({ entityRef: API, ownerRefs: [ALICE] });
      await expect(store.getEntities([API])).resolves.toEqual([
        { entityRef: API, ownerRefs: [ALICE] },
      ]);
    });

    it('copes with more rows than fit in one query', async () => {
      const store = await createStore(databaseId);
      const refs = Array.from({ length: 1200 }, (_, i) => `resource:a/r${i}`);
      const members = refs.map((ref): [string, string] => [SYSTEM, ref]);
      const owners = Object.fromEntries(refs.map(ref => [ref, [SRE]]));
      await store.applySnapshot(snapshot({ [SYSTEM]: [], ...owners }, members));
      await expect(store.getApplicationMembers(SYSTEM)).resolves.toHaveLength(
        1200,
      );
      await expect(
        store.applySnapshot(snapshot({ [SYSTEM]: [] })),
      ).resolves.toEqual({ added: 0, removed: 1200 });
    });

    it('keeps the type and vendor up to date', async () => {
      const knex = await databases.init(databaseId);
      await applyDatabaseMigrations(knex);
      const store = new EntityStore(knex);
      const sync = (fields: { type?: string; vendor?: string }) =>
        store.applySnapshot({
          startedAt: new Date(),
          entities: [{ entityRef: DB, ownerRefs: [], ...fields }],
          members: [],
        });
      const read = () =>
        knex('security_entities').first('type', 'vendor') as Promise<object>;

      // As it was before there were these columns.
      await knex('security_entities').insert({ entity_ref: DB });
      await sync({ type: 'database', vendor: 'aws' });
      expect({ ...(await read()) }).toEqual({
        type: 'database',
        vendor: 'aws',
      });
      await sync({ type: 'cache' });
      expect({ ...(await read()) }).toEqual({ type: 'cache', vendor: null });
      await store.saveEntity({ entityRef: DB, ownerRefs: [], type: 'queue' });
      expect({ ...(await read()) }).toEqual({ type: 'queue', vendor: null });
    });
  });
});

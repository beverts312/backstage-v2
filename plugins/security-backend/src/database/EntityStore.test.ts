import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { EntityStore } from './EntityStore';
import { applyDatabaseMigrations } from './migrations';

jest.setTimeout(60_000);

const API = 'component:default/payments-api';
const DB = 'resource:default/payments-db';

describe('EntityStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'gets entities with their owners, in the order asked for, %p',
    async (databaseId: TestDatabaseId) => {
      const knex = await databases.init(databaseId);
      await applyDatabaseMigrations(knex);
      await knex('security_entities').insert([
        { entity_ref: API },
        { entity_ref: DB },
      ]);
      await knex('security_entity_owners').insert([
        { entity_ref: API, owner_ref: 'user:default/alice' },
        { entity_ref: API, owner_ref: 'group:default/sre' },
      ]);

      const store = new EntityStore(knex);
      await expect(
        store.getEntities([
          DB,
          'component:default/unknown',
          'Component:default/Payments-API',
        ]),
      ).resolves.toEqual([
        { entityRef: DB, ownerRefs: [] },
        undefined,
        {
          entityRef: API,
          ownerRefs: ['group:default/sre', 'user:default/alice'],
        },
      ]);
      await expect(store.getEntities([])).resolves.toEqual([]);
    },
  );
});

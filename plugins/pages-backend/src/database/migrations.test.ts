import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { MIGRATIONS_DIRECTORY } from './migrations';

jest.setTimeout(60_000);

const TABLES = [
  'pages',
  'page_revisions',
  'page_grants',
  'page_assets',
  'page_entity_owners',
  'page_labels',
];

describe('migrations', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'migrates up and down cleanly, %p',
    async (databaseId: TestDatabaseId) => {
      const knex = await databases.init(databaseId);
      const config = { directory: MIGRATIONS_DIRECTORY };

      await knex.migrate.latest(config);
      for (const table of TABLES) {
        await expect(knex.schema.hasTable(table)).resolves.toBe(true);
      }

      await knex.migrate.rollback(config, true);
      for (const table of TABLES) {
        await expect(knex.schema.hasTable(table)).resolves.toBe(false);
      }

      await knex.migrate.latest(config);
      for (const table of TABLES) {
        await expect(knex.schema.hasTable(table)).resolves.toBe(true);
      }

      await knex.destroy();
    },
  );
});

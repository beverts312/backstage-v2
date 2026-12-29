import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { MIGRATIONS_DIRECTORY } from './migrations';

jest.setTimeout(60_000);

const TABLES = [
  'security_entities',
  'security_entity_owners',
  'security_application_members',
  'security_policies',
  'security_policy_names',
  'security_policy_targets',
  'security_policy_revisions',
  'security_scans',
  'security_reports',
  'security_policy_results',
  'security_vulnerabilities',
  'security_vulnerability_aliases',
  'security_findings',
  'security_exemptions',
  'security_frameworks',
  'security_framework_controls',
  'security_control_policies',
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
    },
  );
});

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  /** @param {import('knex').Knex.CreateTableBuilder} table */
  const streamColumns = table => {
    table
      .string('entity_ref')
      .notNullable()
      .references('entity_ref')
      .inTable('security_entities')
      .onDelete('CASCADE');
    table
      .string('source')
      .notNullable()
      .comment('The subject of the access token that reported it');
    table.string('scope', 200).notNullable().comment('What the scan covers');
  };

  await knex.schema.createTable('security_scans', table => {
    table.comment(
      'The last scans by each source of each entity and scope. Locked while a report is recorded',
    );
    streamColumns(table);
    table
      .timestamp('succeeded_at', { useTz: true })
      .nullable()
      .comment('When the last scan that succeeded was completed');
    table
      .timestamp('failed_at', { useTz: true })
      .nullable()
      .comment('When the last scan that failed was completed');
    table.text('error').nullable().comment('Why that one failed');
    table.primary(['entity_ref', 'source', 'scope']);
  });

  await knex.schema.createTable('security_reports', table => {
    table.comment('The reports that were recorded, deleted after a while');
    table.uuid('id').notNullable().primary();
    streamColumns(table);
    table.string('status', 20).notNullable();
    table.text('error').nullable();
    table.string('commit', 100).nullable();
    table.timestamp('completed_at', { useTz: true }).notNullable();
    table.timestamp('received_at', { useTz: true }).notNullable();
    table.index(
      ['entity_ref', 'source', 'scope'],
      'security_reports_stream_idx',
    );
    table.index(['received_at'], 'security_reports_received_at_idx');
  });

  await knex.schema.createTable('security_policy_results', table => {
    table.comment('The latest result of each policy in each scan');
    streamColumns(table);
    table
      .string('policy_id', 200)
      .notNullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table.string('result', 20).notNullable().comment('pass, fail or error');
    table.text('message').nullable();
    table.timestamp('checked_at', { useTz: true }).notNullable();
    table.primary(['entity_ref', 'source', 'scope', 'policy_id']);
    table.index(['policy_id'], 'security_policy_results_policy_id_idx');
  });

  await knex.schema.createTable('security_vulnerabilities', table => {
    table.comment('Vulnerabilities that were reported for some entity');
    table
      .string('id', 100)
      .notNullable()
      .primary()
      .comment('Its CVE ID if it has one, or else its GHSA ID or another');
    table.text('summary').nullable();
    table.text('links').notNullable().comment('JSON list of URLs');
  });

  await knex.schema.createTable('security_vulnerability_aliases', table => {
    table.comment('Other IDs of the vulnerabilities');
    table.string('alias', 100).notNullable().primary();
    table
      .string('vulnerability_id', 100)
      .notNullable()
      .references('id')
      .inTable('security_vulnerabilities')
      .onDelete('CASCADE');
    table.index(
      ['vulnerability_id'],
      'security_vulnerability_aliases_vulnerability_id_idx',
    );
  });

  await knex.schema.createTable('security_findings', table => {
    table.comment('Failures of policies, and vulnerabilities, of entities');
    table.uuid('id').notNullable().primary();
    streamColumns(table);
    table
      .string('identity', 64)
      .notNullable()
      .comment('Hash of what makes it the same finding in the next report');
    table
      .string('policy_id', 200)
      .nullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table
      .string('vulnerability_id', 100)
      .nullable()
      .references('id')
      .inTable('security_vulnerabilities')
      .comment('Either this or policy_id is set');
    table.string('subject', 500).nullable();
    table.text('message').nullable();
    table
      .integer('occurrences')
      .notNullable()
      .comment('How many times the last report had it');
    table.string('severity', 20).nullable().comment('Of a vulnerability');
    table.double('cvss').nullable();
    table.string('package', 300).nullable();
    table.text('installed').nullable();
    table.text('fixed').nullable();
    table.string('state', 20).notNullable().comment('open or resolved');
    table.timestamp('first_seen_at', { useTz: true }).notNullable();
    table.timestamp('last_seen_at', { useTz: true }).notNullable();
    table.timestamp('resolved_at', { useTz: true }).nullable();
    table
      .timestamp('reopened_at', { useTz: true })
      .nullable()
      .comment('When it was last found again after it was resolved');
    table.unique(['entity_ref', 'source', 'scope', 'identity'], {
      indexName: 'security_findings_identity_uniq',
    });
    table.index(['policy_id', 'state'], 'security_findings_policy_id_idx');
    table.index(
      ['vulnerability_id', 'state'],
      'security_findings_vulnerability_id_idx',
    );
    table.index(['state', 'resolved_at'], 'security_findings_state_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('security_findings');
  await knex.schema.dropTable('security_vulnerability_aliases');
  await knex.schema.dropTable('security_vulnerabilities');
  await knex.schema.dropTable('security_policy_results');
  await knex.schema.dropTable('security_reports');
  await knex.schema.dropTable('security_scans');
};

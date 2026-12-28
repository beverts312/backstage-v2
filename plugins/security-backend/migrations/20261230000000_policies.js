/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('security_policies', table => {
    table.comment('Policies. They are retired, never deleted');
    table.string('id', 200).notNullable().primary();
    table
      .string('normalized_id', 200)
      .notNullable()
      .comment('The ID in lower case, for finding and sorting');
    table.string('name', 200).notNullable();
    table.string('category', 100).notNullable();
    table.string('severity', 20).notNullable();
    table.text('description').notNullable().comment('Markdown');
    table.text('remediation').notNullable().comment('Markdown');
    table.string('state', 20).notNullable();
    table.integer('revision').notNullable().comment('The current revision');
    table.string('created_by').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.string('updated_by').notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table.unique(['normalized_id'], {
      indexName: 'security_policies_normalized_id_uniq',
    });
    table.index(['state', 'severity'], 'security_policies_state_idx');
    table.index(['category'], 'security_policies_category_idx');
  });

  await knex.schema.createTable('security_policy_names', table => {
    table.comment(
      'The ID and aliases of each policy in one table, so that one key keeps them unique across all policies',
    );
    table
      .string('normalized_name', 200)
      .notNullable()
      .primary()
      .comment('The ID or alias in lower case');
    table
      .string('policy_id', 200)
      .notNullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table.string('name', 200).notNullable();
    table
      .integer('position')
      .notNullable()
      .comment('0 for the ID, then the order of the aliases');
    table.index(['policy_id'], 'security_policy_names_policy_id_idx');
  });

  await knex.schema.createTable('security_policy_targets', table => {
    table.comment('Which entities each policy applies to');
    table
      .string('policy_id', 200)
      .notNullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table.integer('position').notNullable();
    table.string('kind', 20).notNullable();
    table.string('type', 100).nullable().comment('Null for every type');
    table.string('vendor', 100).nullable().comment('Null for every vendor');
    table.primary(['policy_id', 'position']);
    table.index(['kind', 'type'], 'security_policy_targets_kind_idx');
  });

  await knex.schema.createTable('security_policy_revisions', table => {
    table.comment('What each policy was after each change. Never changed');
    table
      .string('policy_id', 200)
      .notNullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table.integer('revision').notNullable();
    table.text('snapshot').notNullable().comment('JSON: content and state');
    table.string('author_ref').notNullable();
    table.text('comment').nullable().comment('Why the change was made');
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.primary(['policy_id', 'revision']);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('security_policy_revisions');
  await knex.schema.dropTable('security_policy_targets');
  await knex.schema.dropTable('security_policy_names');
  await knex.schema.dropTable('security_policies');
};

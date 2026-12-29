/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('security_frameworks', table => {
    table.comment('Compliance frameworks, whose controls policies support');
    table.string('id', 200).notNullable().primary();
    table
      .string('normalized_id', 200)
      .notNullable()
      .comment('The ID in lower case, for finding');
    table.string('name', 200).notNullable();
    table.string('version', 50).nullable();
    table.text('description').notNullable().comment('Markdown');
    table.integer('revision').notNullable().comment('The current revision');
    table.string('created_by').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.string('updated_by').notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table
      .text('imported')
      .nullable()
      .comment(
        'JSON: the content that the last import gave it, to tell what was edited since. Null if it was never in one',
      );
    table.unique(['normalized_id'], {
      indexName: 'security_frameworks_normalized_id_uniq',
    });
  });

  await knex.schema.createTable('security_framework_controls', table => {
    table.comment('The controls of each framework');
    table
      .string('framework_id', 200)
      .notNullable()
      .references('id')
      .inTable('security_frameworks')
      .onDelete('CASCADE');
    table
      .string('normalized_id', 100)
      .notNullable()
      .comment('The ID in lower case');
    table.string('id', 100).notNullable();
    table.string('name', 500).notNullable();
    table.text('description').notNullable().comment('Markdown');
    table.primary(['framework_id', 'normalized_id']);
  });

  await knex.schema.createTable('security_control_policies', table => {
    table.comment('The policies that support each control');
    table.string('framework_id', 200).notNullable();
    table.string('control_id', 100).notNullable().comment('In lower case');
    table
      .string('policy_id', 200)
      .notNullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table.primary(['framework_id', 'control_id', 'policy_id']);
    table
      .foreign(['framework_id', 'control_id'])
      .references(['framework_id', 'normalized_id'])
      .inTable('security_framework_controls')
      .onDelete('CASCADE');
    table.index(['policy_id'], 'security_control_policies_policy_id_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('security_control_policies');
  await knex.schema.dropTable('security_framework_controls');
  await knex.schema.dropTable('security_frameworks');
};

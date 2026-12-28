/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('security_entities', table => {
    table
      .timestamp('looked_up_at', { useTz: true })
      .nullable()
      .comment('When it was last looked up by itself, outside a refresh');
    table
      .timestamp('removed_at', { useTz: true })
      .nullable()
      .comment('When it was found to be gone from the catalog. Hidden if set');
  });

  await knex.schema.createTable('security_application_members', table => {
    table.comment(
      'What an application (a system or component) is made of, itself excluded',
    );
    table
      .string('application_ref')
      .notNullable()
      .references('entity_ref')
      .inTable('security_entities')
      .onDelete('CASCADE');
    table
      .string('entity_ref')
      .notNullable()
      .references('entity_ref')
      .inTable('security_entities')
      .onDelete('CASCADE');
    table.primary(['application_ref', 'entity_ref']);
    table.index(['entity_ref'], 'security_application_members_entity_ref_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('security_application_members');
  await knex.schema.alterTable('security_entities', table => {
    table.dropColumn('looked_up_at');
    table.dropColumn('removed_at');
  });
};

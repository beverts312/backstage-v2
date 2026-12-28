/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('security_entities', table => {
    table.comment('Catalog entities that have something recorded about them');
    table
      .string('entity_ref')
      .notNullable()
      .primary()
      .comment('Entity ref, in lower case');
  });

  await knex.schema.createTable('security_entity_owners', table => {
    table.comment('Owners of the entities, copied from the catalog');
    table
      .string('entity_ref')
      .notNullable()
      .references('entity_ref')
      .inTable('security_entities')
      .onDelete('CASCADE');
    table
      .string('owner_ref')
      .notNullable()
      .comment('User or group ref, in lower case');
    table.primary(['entity_ref', 'owner_ref']);
    table.index(['owner_ref'], 'security_entity_owners_owner_ref_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('security_entity_owners');
  await knex.schema.dropTable('security_entities');
};

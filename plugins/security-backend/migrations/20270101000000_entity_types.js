/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('security_entities', table => {
    table
      .text('type')
      .nullable()
      .comment('The spec.type in lower case. Set by the next refresh');
    table.text('vendor').nullable().comment('The spec.vendor in lower case');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('security_entities', table => {
    table.dropColumn('type');
    table.dropColumn('vendor');
  });
};

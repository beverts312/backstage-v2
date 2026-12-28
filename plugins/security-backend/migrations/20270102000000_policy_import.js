/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('security_policies', table => {
    table
      .text('imported')
      .nullable()
      .comment(
        'JSON: the content and state that the last import gave it, to tell what was edited since. Null if it was never in one',
      );
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('security_policies', table => {
    table.dropColumn('imported');
  });
};

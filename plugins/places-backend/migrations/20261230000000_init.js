// @ts-check

/**
 * Initial schema for the places plugin.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('place_layouts', table => {
    table.comment(
      'Where each place is, how big it is, and where things are in it. Those of places that are no longer in the catalog are kept.',
    );
    table.string('place_ref', 300).primary().notNullable();
    table
      .integer('version')
      .notNullable()
      .comment('Goes up with each change, to find changes at the same time');
    table
      .text('layout', 'longtext')
      .notNullable()
      .comment('A PlaceLayout, as JSON');
    table.string('updated_by', 300).notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('place_layouts');
};

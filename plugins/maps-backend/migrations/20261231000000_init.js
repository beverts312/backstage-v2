// @ts-check

/**
 * Initial schema for the maps plugin.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('positions', table => {
    table.comment(
      // Without apostrophes, which knex does not escape for Postgres.
      'Where addresses are. Google only allows to keep this for 30 days, and no more than coordinates.',
    );
    table
      .string('address_hash', 64)
      .primary()
      .notNullable()
      .comment('SHA-256 of the address, which is not kept itself');
    table.double('latitude').comment('Null if the address was not found');
    table.double('longitude');
    table
      .string('precision', 16)
      .comment('address, city, region or country, which is not from Google');
    table.timestamp('created_at', { useTz: true }).notNullable().index();
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('positions');
};

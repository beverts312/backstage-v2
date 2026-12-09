// @ts-check

/**
 * Allows each author only one open change request per term.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.raw(
    "CREATE UNIQUE INDEX glossary_change_requests_open_uniq ON glossary_change_requests (term_id, author_ref) WHERE status = 'open' AND term_id IS NOT NULL",
  );
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.raw('DROP INDEX glossary_change_requests_open_uniq');
};

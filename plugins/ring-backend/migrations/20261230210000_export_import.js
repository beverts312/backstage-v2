// @ts-check

/**
 * Whether an exported recording is to become a media asset.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('ring_exports', table => {
    table.string('import_status', 20).comment('Null if nobody asked for it');
    table.text('import_error').comment('Why it failed, or only did in part');
    table
      .timestamp('import_until', { useTz: true })
      .comment('Renewed by the backend that waits to import it, or it is gone');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('ring_exports', table => {
    table.dropColumns('import_status', 'import_error', 'import_until');
  });
};

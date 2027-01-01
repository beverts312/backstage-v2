// @ts-check

/**
 * Workflows to start on new assets, once the catalog has them.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('media_pending_runs', table => {
    table.comment('Automatic workflows that are still to start');
    table.string('asset_ref').notNullable();
    table.string('workflow').notNullable().comment('The ID in media.workflows');
    table
      .string('started_by')
      .notNullable()
      .comment('The entity ref of the user who imported the file');
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.primary(['asset_ref', 'workflow']);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('media_pending_runs');
};

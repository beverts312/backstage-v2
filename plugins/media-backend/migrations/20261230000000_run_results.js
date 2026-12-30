// @ts-check

/**
 * How runs went, as Temporal forgets that after a while.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('media_runs', table => {
    table.string('state', 20).comment('Empty until it is known how it ended');
    table.string('temporal_run_id');
    table.timestamp('finished_at', { useTz: true });
    table.text('reason').comment('Why it failed, in words for users');
    table.index(['asset_ref', 'started_at'], 'media_runs_asset_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('media_runs', table => {
    table.dropIndex(['asset_ref', 'started_at'], 'media_runs_asset_idx');
    table.dropColumns('state', 'temporal_run_id', 'finished_at', 'reason');
  });
};

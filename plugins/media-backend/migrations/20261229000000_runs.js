// @ts-check

/**
 * The runs of workflows for assets.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('media_runs', table => {
    table.comment(
      'Which asset a run is for. Only a worker with the ID of one that is running may change the asset.',
    );
    table.uuid('id').primary().notNullable();
    table.string('asset_ref', 600).notNullable();
    table.string('workflow', 100).notNullable();
    table.string('namespace').notNullable();
    table.string('temporal_id').notNullable();
    table.string('started_by').notNullable();
    table.timestamp('started_at', { useTz: true }).notNullable();
    table.index(['started_at'], 'media_runs_started_at_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('media_runs');
};

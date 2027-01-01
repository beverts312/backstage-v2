// @ts-check

/**
 * Imports of many files, which run in the background.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('media_import_jobs', table => {
    table.comment('Imports of many files as assets');
    table.uuid('id').primary().notNullable();
    table.string('bucket_ref', 600).notNullable();
    table.string('state', 20).notNullable();
    table.boolean('is_stopping').notNullable().defaultTo(false);
    table.string('started_by').notNullable();
    table.timestamp('started_at', { useTz: true }).notNullable();
    table.timestamp('finished_at', { useTz: true });
    table
      .timestamp('heartbeat_at', { useTz: true })
      .notNullable()
      .comment('If it is old, whatever ran the import is gone');
    table
      .text('options')
      .notNullable()
      .comment('What all files have in common, as JSON');
    table.index(
      ['started_by', 'started_at'],
      'media_import_jobs_started_by_idx',
    );
  });
  await knex.schema.createTable('media_import_job_files', table => {
    table.comment('The files of imports, and what became of them');
    table
      .uuid('job_id')
      .notNullable()
      .references('id')
      .inTable('media_import_jobs')
      .onDelete('CASCADE');
    table.integer('position').notNullable();
    table.string('bucket_ref', 600).notNullable();
    table.text('path').notNullable();
    table.string('state', 20).notNullable();
    table.text('fields').notNullable().comment('What only it has, as JSON');
    table.string('entity_ref').comment('The new asset');
    table.text('message').comment('Why it failed, in words for users');
    table.primary(['job_id', 'position']);
  });
  // So that two imports never make two assets of a file.
  await knex.raw(
    "create unique index media_import_job_files_pending_idx on media_import_job_files (bucket_ref, path) where state = 'pending'",
  );
  await knex.schema.alterTable('media_pending_runs', table => {
    table
      .boolean('is_chosen')
      .notNullable()
      .defaultTo(false)
      .comment('Whether the user chose it, so it is not an automatic one');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('media_pending_runs', table => {
    table.dropColumn('is_chosen');
  });
  await knex.schema.dropTable('media_import_job_files');
  await knex.schema.dropTable('media_import_jobs');
};

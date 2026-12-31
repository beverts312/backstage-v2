// @ts-check

/**
 * Scans of storage locations, and the media files that they found without an asset.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('media_scans', table => {
    table.comment('Scans for media files that no asset has');
    table.uuid('id').primary().notNullable();
    table.string('bucket_ref', 600).notNullable();
    table
      .text('folder')
      .notNullable()
      .comment('Empty for all of it, or ends in a slash');
    table.string('state', 20).notNullable();
    table.string('started_by').notNullable();
    table.timestamp('started_at', { useTz: true }).notNullable();
    table.timestamp('finished_at', { useTz: true });
    table
      .timestamp('heartbeat_at', { useTz: true })
      .notNullable()
      .comment('If it is old, whatever ran the scan is gone');
    table.text('page_token').comment('Where to go on');
    table.integer('files_seen').notNullable().defaultTo(0);
    table.text('reason').comment('Why it failed, in words for users');
    table.index(['started_at'], 'media_scans_started_at_idx');
  });
  // One at a time for each place, also with several instances.
  await knex.raw(
    "create unique index media_scans_running_idx on media_scans (bucket_ref, folder) where state = 'running'",
  );
  await knex.schema.createTable('media_scan_files', table => {
    table.comment('Media files that no asset had when they were found');
    table
      .uuid('scan_id')
      .notNullable()
      .references('id')
      .inTable('media_scans')
      .onDelete('CASCADE');
    table.text('path').notNullable();
    table.string('type', 20).notNullable();
    table.bigInteger('size').notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table.primary(['scan_id', 'path']);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('media_scan_files');
  await knex.schema.dropTable('media_scans');
};

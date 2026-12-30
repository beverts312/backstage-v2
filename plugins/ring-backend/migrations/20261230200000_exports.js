// @ts-check

/**
 * Recordings that someone chose to copy to a bucket.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('ring_exports', table => {
    table.comment('Recordings to copy to a bucket, and those that were');
    table.string('id', 36).primary().notNullable();
    table.string('event_id', 500).notNullable().unique();
    table.string('device_id', 255).notNullable();
    table.string('kind', 20).notNullable();
    table.timestamp('start_at', { useTz: true }).notNullable();
    table.timestamp('end_at', { useTz: true }).notNullable();
    table.boolean('audio').notNullable();
    table.string('bucket_ref', 255).notNullable();
    table.text('target').notNullable().comment('The bucket itself, as JSON');
    table.text('folder').notNullable().comment('With that of the camera');
    table.string('status', 20).notNullable();
    table.text('error').comment('Why it failed, or has to wait');
    table.text('files').notNullable().comment('Those that are done, as JSON');
    table.integer('attempts').notNullable();
    table.timestamp('next_at', { useTz: true }).notNullable();
    table.string('claim', 36).notNullable().comment('Who runs it, if someone');
    table.string('created_by', 255).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().index();
    table.index(['status', 'next_at']);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('ring_exports');
};

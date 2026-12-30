// @ts-check

/**
 * Initial schema for the Ring plugin.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('ring_link', table => {
    table.comment('The linked account. Always has one row, to lock');
    table.integer('id').primary().notNullable();
    table.text('sealed').comment('Encrypted tokens, or null without a link');
  });
  await knex('ring_link').insert({ id: 1, sealed: null });

  await knex.schema.createTable('ring_unclaimed_links', table => {
    table.comment(
      'Tokens that nobody has linked yet. Deleted after 10 minutes',
    );
    table.string('account_id', 255).primary().notNullable();
    table.text('sealed').notNullable().comment('Encrypted tokens');
    table.timestamp('received_at', { useTz: true }).notNullable().index();
  });

  await knex.schema.createTable('ring_webhooks', table => {
    table.comment('Those that were handled, as Ring can send one again');
    table.string('request_id', 255).primary().notNullable();
    table.timestamp('received_at', { useTz: true }).notNullable().index();
  });

  await knex.schema.createTable('ring_detections', table => {
    table.comment('What was seen, which only the webhooks say');
    table.string('device_id', 255).notNullable();
    table.timestamp('at', { useTz: true }).notNullable().index();
    table.string('detection', 20).notNullable();
    table.primary(['device_id', 'at', 'detection']);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('ring_detections');
  await knex.schema.dropTable('ring_webhooks');
  await knex.schema.dropTable('ring_unclaimed_links');
  await knex.schema.dropTable('ring_link');
};

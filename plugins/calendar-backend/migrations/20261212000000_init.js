// @ts-check

/**
 * Initial schema for the calendar plugin.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('calendar_events', table => {
    table.comment('Company events. Deleted events are kept with deleted_at.');
    table.uuid('id').primary().notNullable();
    table.string('title', 200).notNullable();
    table.text('description').notNullable().comment('Markdown');
    table.boolean('all_day').notNullable();
    table
      .string('event_start', 30)
      .notNullable()
      .comment('YYYY-MM-DD for all-day events, else an ISO instant in UTC');
    table
      .string('event_end', 30)
      .notNullable()
      .comment('Like event_start; exclusive for all-day events');
    table.string('time_zone', 100).notNullable();
    table.string('rrule', 500).nullable();
    table
      .timestamp('range_start', { useTz: true })
      .notNullable()
      .comment('Before every occurrence, for range queries');
    table
      .timestamp('range_end', { useTz: true })
      .nullable()
      .comment('After every occurrence; null for a series without an end');
    table.string('location', 500).nullable();
    table.string('url', 2000).nullable();
    table.string('category', 100).nullable();
    table.string('owner_ref').nullable();
    table.string('created_by').notNullable();
    table.string('updated_by').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table.timestamp('deleted_at', { useTz: true }).nullable();
    table.index(['range_start', 'range_end'], 'calendar_events_range_idx');
    table.index(['category'], 'calendar_events_category_idx');
  });

  await knex.schema.createTable('calendar_event_entities', table => {
    table.comment('Catalog entities an event is linked to');
    table
      .uuid('event_id')
      .notNullable()
      .references('id')
      .inTable('calendar_events')
      .onDelete('CASCADE');
    table.string('entity_ref').notNullable();
    table.integer('position').notNullable();
    table.primary(['event_id', 'entity_ref']);
    table.index(['entity_ref'], 'calendar_event_entities_entity_ref_idx');
  });

  await knex.schema.createTable('calendar_event_exceptions', table => {
    table.comment('Cancelled and changed occurrences of recurring events');
    table
      .uuid('event_id')
      .notNullable()
      .references('id')
      .inTable('calendar_events')
      .onDelete('CASCADE');
    table
      .string('original_start', 30)
      .notNullable()
      .comment("The occurrence's start in the series, like event_start");
    table.boolean('cancelled').notNullable();
    table.text('overrides').nullable().comment('JSON');
    table.primary(['event_id', 'original_start']);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('calendar_event_exceptions');
  await knex.schema.dropTable('calendar_event_entities');
  await knex.schema.dropTable('calendar_events');
};

// @ts-check

/**
 * Adds page labels, and when each page was published, which feeds of
 * published pages sort by.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('page_labels', table => {
    table.comment('Labels on pages');
    table
      .uuid('page_id')
      .notNullable()
      .references('id')
      .inTable('pages')
      .onDelete('CASCADE');
    table.string('label', 40).notNullable();
    table.primary(['page_id', 'label']);
    table.index(['label'], 'page_labels_label_idx');
  });

  await knex.schema.alterTable('pages', table => {
    table
      .timestamp('published_at', { useTz: true })
      .nullable()
      .comment('When the published revision was published');
    table.index(['published_at'], 'pages_published_at_idx');
  });
  // Existing pages were published when their revision was saved.
  await knex.raw(
    'UPDATE pages SET published_at = (SELECT created_at FROM page_revisions WHERE page_revisions.id = pages.published_revision_id) WHERE published_revision_id IS NOT NULL',
  );
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('pages', table => {
    table.dropIndex(['published_at'], 'pages_published_at_idx');
    table.dropColumn('published_at');
  });
  await knex.schema.dropTable('page_labels');
};

// @ts-check

/**
 * Initial schema for the pages plugin.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('pages', table => {
    table.comment('Content pages, forming a tree via parent_id');
    table.uuid('id').primary().notNullable();
    table.string('slug', 100).notNullable();
    table.string('title', 200).notNullable();
    table
      .uuid('parent_id')
      .nullable()
      .references('id')
      .inTable('pages')
      .onDelete('RESTRICT');
    table
      .string('entity_ref')
      .nullable()
      .comment('Catalog entity the page is attached to');
    table.string('owner_ref').notNullable();
    table.string('visibility', 20).notNullable();
    table.string('status', 20).notNullable();
    table.uuid('latest_revision_id').nullable();
    table.uuid('published_revision_id').nullable();
    table.string('created_by').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table.timestamp('deleted_at', { useTz: true }).nullable();
    table.index(['parent_id'], 'pages_parent_id_idx');
    table.index(['entity_ref'], 'pages_entity_ref_idx');
    table.index(['status'], 'pages_status_idx');
  });

  // Slugs are unique among the live (not soft-deleted) children of a parent.
  // A plain unique index would not cover top-level pages, whose parent_id is
  // NULL, so top-level pages get their own partial index.
  await knex.raw(
    'CREATE UNIQUE INDEX pages_parent_slug_uniq ON pages (parent_id, slug) WHERE deleted_at IS NULL AND parent_id IS NOT NULL',
  );
  await knex.raw(
    'CREATE UNIQUE INDEX pages_root_slug_uniq ON pages (slug) WHERE deleted_at IS NULL AND parent_id IS NULL',
  );

  await knex.schema.createTable('page_revisions', table => {
    table.comment('Immutable content revisions of pages');
    table.uuid('id').primary().notNullable();
    table
      .uuid('page_id')
      .notNullable()
      .references('id')
      .inTable('pages')
      .onDelete('CASCADE');
    table.string('title', 200).notNullable();
    table.text('content').notNullable().comment('Tiptap JSON document');
    table
      .text('content_text')
      .notNullable()
      .comment('Plain text derived from content');
    table.string('author_ref').notNullable();
    table.string('message', 500).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.index(['page_id', 'created_at'], 'page_revisions_page_id_idx');
  });

  await knex.schema.createTable('page_grants', table => {
    table.comment('Roles granted to users and groups on pages');
    table
      .uuid('page_id')
      .notNullable()
      .references('id')
      .inTable('pages')
      .onDelete('CASCADE');
    table.string('principal_ref').notNullable();
    table.string('role', 20).notNullable();
    table.primary(['page_id', 'principal_ref']);
    table.index(['principal_ref'], 'page_grants_principal_ref_idx');
  });

  await knex.schema.createTable('page_assets', table => {
    table.comment('Files and images uploaded to pages');
    table.uuid('id').primary().notNullable();
    table
      .uuid('page_id')
      .notNullable()
      .references('id')
      .inTable('pages')
      .onDelete('CASCADE');
    table.string('filename').notNullable();
    table.string('mime').notNullable();
    table.bigInteger('size').notNullable();
    table
      .string('storage_key')
      .nullable()
      .comment('Key in external storage, if not stored in the data column');
    table.binary('data').nullable();
    table.string('created_by').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.index(['page_id'], 'page_assets_page_id_idx');
  });

  await knex.schema.createTable('page_entity_owners', table => {
    table.comment(
      'Denormalised owners of the catalog entity a page is attached to',
    );
    table
      .uuid('page_id')
      .notNullable()
      .references('id')
      .inTable('pages')
      .onDelete('CASCADE');
    table.string('owner_ref').notNullable();
    table.primary(['page_id', 'owner_ref']);
    table.index(['owner_ref'], 'page_entity_owners_owner_ref_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('page_entity_owners');
  await knex.schema.dropTable('page_assets');
  await knex.schema.dropTable('page_grants');
  await knex.schema.dropTable('page_revisions');
  await knex.schema.dropTable('pages');
};

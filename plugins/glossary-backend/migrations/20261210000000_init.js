// @ts-check

/**
 * Initial schema for the glossary plugin.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('glossary_terms', table => {
    table.comment('Glossary terms. Soft-deleted terms keep their revisions.');
    table.uuid('id').primary().notNullable();
    table.string('slug', 200).notNullable();
    table.string('name', 200).notNullable();
    table
      .string('normalized_name', 200)
      .notNullable()
      .comment('The name after normalizeTermName, for sorting and A-Z');
    table.text('definition').notNullable().comment('Markdown');
    table.string('owner_ref').notNullable();
    table.uuid('current_revision_id').nullable();
    table.string('created_by').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table.timestamp('deleted_at', { useTz: true }).nullable();
    table.index(['normalized_name'], 'glossary_terms_normalized_name_idx');
    table.index(['owner_ref'], 'glossary_terms_owner_ref_idx');
  });

  // Slugs are unique among live terms, so a deleted term's slug can be reused.
  await knex.raw(
    'CREATE UNIQUE INDEX glossary_terms_slug_uniq ON glossary_terms (slug) WHERE deleted_at IS NULL',
  );

  await knex.schema.createTable('glossary_term_aliases', table => {
    table.comment(
      'Names and aliases of live terms. The name of each term is stored here with kind name, so that one unique index keeps names and aliases unique across all live terms.',
    );
    table
      .uuid('term_id')
      .notNullable()
      .references('id')
      .inTable('glossary_terms')
      .onDelete('CASCADE');
    table.string('alias', 200).notNullable();
    table
      .string('kind', 20)
      .notNullable()
      .comment("'name', 'synonym' or 'acronym'");
    table.string('normalized_alias', 200).notNullable();
    table
      .integer('position')
      .notNullable()
      .comment('Order of the alias on its term');
    table.unique(['normalized_alias'], {
      indexName: 'glossary_term_aliases_normalized_alias_uniq',
    });
    table.index(['term_id'], 'glossary_term_aliases_term_id_idx');
  });

  await knex.schema.createTable('glossary_term_relations', table => {
    table.comment('Related terms, stored in both directions');
    table
      .uuid('term_id')
      .notNullable()
      .references('id')
      .inTable('glossary_terms')
      .onDelete('CASCADE');
    table
      .uuid('related_term_id')
      .notNullable()
      .references('id')
      .inTable('glossary_terms')
      .onDelete('CASCADE');
    table.primary(['term_id', 'related_term_id']);
    table.index(['related_term_id'], 'glossary_term_relations_related_idx');
  });

  await knex.schema.createTable('glossary_term_revisions', table => {
    table.comment('Immutable snapshots of terms, one per change');
    table.uuid('id').primary().notNullable();
    table
      .uuid('term_id')
      .notNullable()
      .references('id')
      .inTable('glossary_terms')
      .onDelete('CASCADE');
    table
      .text('snapshot')
      .notNullable()
      .comment('JSON: name, definition, aliases, relatedTermIds, ownerRef');
    table.string('author_ref').notNullable();
    table.string('approved_by').nullable();
    table.uuid('change_request_id').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.index(['term_id', 'created_at'], 'glossary_term_revisions_term_idx');
  });

  await knex.schema.createTable('glossary_change_requests', table => {
    table.comment('Proposed changes to terms, awaiting or after review');
    table.uuid('id').primary().notNullable();
    table
      .uuid('term_id')
      .nullable()
      .references('id')
      .inTable('glossary_terms')
      .onDelete('CASCADE')
      .comment('Null for a new term until the request is approved');
    table.string('action', 20).notNullable();
    table
      .text('proposed')
      .nullable()
      .comment('JSON term input; null for a delete request');
    table
      .uuid('base_revision_id')
      .nullable()
      .references('id')
      .inTable('glossary_term_revisions')
      .onDelete('SET NULL');
    table.string('status', 20).notNullable();
    table.string('author_ref').notNullable();
    table.text('comment').nullable();
    table.string('reviewer_ref').nullable();
    table.text('review_comment').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
    table.timestamp('updated_at', { useTz: true }).notNullable();
    table.timestamp('resolved_at', { useTz: true }).nullable();
    table.index(
      ['status', 'created_at'],
      'glossary_change_requests_status_idx',
    );
    table.index(['term_id'], 'glossary_change_requests_term_id_idx');
    table.index(['author_ref'], 'glossary_change_requests_author_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('glossary_change_requests');
  await knex.schema.dropTable('glossary_term_revisions');
  await knex.schema.dropTable('glossary_term_relations');
  await knex.schema.dropTable('glossary_term_aliases');
  await knex.schema.dropTable('glossary_terms');
};

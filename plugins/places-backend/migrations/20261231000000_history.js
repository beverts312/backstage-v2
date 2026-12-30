// @ts-check

/**
 * Keeps every version of each layout, by the save that made it. Layouts that are
 * there already are the first version that is known.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('layout_saves', table => {
    table.comment('Changes to the layouts of one or more places at once');
    table.increments('id').notNullable();
    table
      .string('kind', 20)
      .notNullable()
      .comment("'first', 'save', 'move' of a thing or 'restore'");
    table
      .integer('restored_from')
      .nullable()
      .comment('The save whose layouts were restored');
    table.string('saved_by', 300).notNullable();
    table.timestamp('saved_at', { useTz: true }).notNullable();
  });
  await knex.schema.createTable('layout_versions', table => {
    table.comment('Every version of the layout of each place');
    table.string('place_ref', 300).notNullable();
    table.integer('version').notNullable();
    table
      .integer('save_id')
      .notNullable()
      .references('id')
      .inTable('layout_saves');
    table
      .text('layout', 'longtext')
      .nullable()
      .comment('A PlaceLayout, as JSON. NULL if it was removed');
    table.primary(['place_ref', 'version']);
    table.index(['save_id'], 'layout_versions_save_id_idx');
  });
  // NULL if it was removed, so that its versions still go up.
  await knex.schema.alterTable('place_layouts', table => {
    table.setNullable('layout');
  });

  const latest = await knex('place_layouts')
    .orderBy('updated_at', 'desc')
    .first();
  if (latest) {
    await knex('layout_saves').insert({
      kind: 'first',
      saved_by: latest.updated_by,
      saved_at: latest.updated_at,
    });
    const { id } = await knex('layout_saves').first('id');
    await knex
      .into(
        knex.raw('?? (??, ??, ??, ??)', [
          'layout_versions',
          'place_ref',
          'version',
          'save_id',
          'layout',
        ]),
      )
      .insert(
        knex('place_layouts').select(
          'place_ref',
          'version',
          knex.raw('?', [id]),
          'layout',
        ),
      );
  }
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex('place_layouts').whereNull('layout').delete();
  await knex.schema.alterTable('place_layouts', table => {
    table.dropNullable('layout');
  });
  await knex.schema.dropTable('layout_versions');
  await knex.schema.dropTable('layout_saves');
};

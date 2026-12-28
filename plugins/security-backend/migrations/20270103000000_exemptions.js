/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('security_exemptions', table => {
    table.comment(
      'Accepted failures of a policy, or vulnerabilities, of an entity. Whether one counts depends on its decision and its dates, so nothing changes here when it starts or ends',
    );
    table.uuid('id').notNullable().primary();
    table
      .string('entity_ref')
      .notNullable()
      .references('entity_ref')
      .inTable('security_entities')
      .onDelete('CASCADE');
    table
      .string('policy_id', 200)
      .nullable()
      .references('id')
      .inTable('security_policies')
      .onDelete('CASCADE');
    table
      .string('vulnerability_id', 100)
      .nullable()
      .references('id')
      .inTable('security_vulnerabilities')
      .comment('Either this or policy_id is set');
    table.string('reason', 40).notNullable();
    table.timestamp('starts_at', { useTz: true }).notNullable();
    table
      .timestamp('ends_at', { useTz: true })
      .notNullable()
      .comment('It no longer counts at this moment');
    table.string('requested_by').notNullable();
    table.timestamp('requested_at', { useTz: true }).notNullable();
    table.text('request_comment').notNullable();
    table
      .string('decision', 20)
      .nullable()
      .comment('approve or reject. Null while it waits');
    table.string('decided_by').nullable();
    table.timestamp('decided_at', { useTz: true }).nullable();
    table.text('decision_comment').nullable();
    table.string('revoked_by').nullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table.text('revocation_comment').nullable();
    table.index(['entity_ref'], 'security_exemptions_entity_ref_idx');
    table.index(['policy_id'], 'security_exemptions_policy_id_idx');
    table.index(
      ['vulnerability_id'],
      'security_exemptions_vulnerability_id_idx',
    );
    table.index(['ends_at'], 'security_exemptions_ends_at_idx');
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTable('security_exemptions');
};

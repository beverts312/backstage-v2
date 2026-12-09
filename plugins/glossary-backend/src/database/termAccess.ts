import { PermissionCriteria } from '@backstage/plugin-permission-common';
import { Knex } from 'knex';
import { GlossaryTermAccess, GlossaryTermFilter } from '../permissions';

/** The term columns a filter may name, compared ignoring case. */
const COLUMNS: Record<GlossaryTermFilter['property'], string> = {
  owner_ref: 'owner_ref',
};

function applyCriteria(
  query: Knex.QueryBuilder,
  criteria: PermissionCriteria<GlossaryTermFilter>,
  table: string,
) {
  if ('allOf' in criteria) {
    for (const part of criteria.allOf) {
      query.where(sub => applyCriteria(sub, part, table));
    }
  } else if ('anyOf' in criteria) {
    query.where(any => {
      for (const part of criteria.anyOf) {
        any.orWhere(sub => applyCriteria(sub, part, table));
      }
    });
  } else if ('not' in criteria) {
    query.whereNot(sub => applyCriteria(sub, criteria.not, table));
  } else if (criteria.values.length === 0) {
    query.whereRaw('1 = 0');
  } else {
    const values = criteria.values.map(v => v.toLowerCase());
    query.whereRaw(`lower(??) in (${values.map(() => '?').join(', ')})`, [
      `${table}.${COLUMNS[criteria.property]}`,
      ...values,
    ]);
  }
}

/**
 * Limits a query on the terms table to the terms the access allows.
 *
 * @param table - The name or alias the terms table has in the query.
 */
export function applyTermAccess(
  query: Knex.QueryBuilder,
  access: GlossaryTermAccess,
  table: string,
) {
  if (access === 'all') {
    return query;
  }
  if (access === 'none') {
    return query.whereRaw('1 = 0');
  }
  return query.where(sub => applyCriteria(sub, access, table));
}

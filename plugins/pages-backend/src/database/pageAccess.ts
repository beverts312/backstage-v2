import { PermissionCriteria } from '@backstage/plugin-permission-common';
import {
  PAGE_GRANT_ROLE_RANK,
  PageGrantRole,
  isRoleAtLeast,
} from '@beverts312/backstage-plugin-pages-common';
import { Knex } from 'knex';
import { PageAccess, PageFilter } from '../permissions';

const ROLES = Object.keys(PAGE_GRANT_ROLE_RANK) as PageGrantRole[];

/** `lower(column) in (values)`, or false for no values. */
function whereLowerIn(
  query: Knex.QueryBuilder,
  column: string,
  values: string[],
) {
  if (values.length === 0) {
    return query.whereRaw('1 = 0');
  }
  return query.whereRaw(`lower(??) in (${values.map(() => '?').join(', ')})`, [
    column,
    ...values.map(v => v.toLowerCase()),
  ]);
}

function applyFilter(
  query: Knex.QueryBuilder,
  filter: PageFilter,
  table: string,
) {
  switch (filter.rule) {
    case 'owner':
      return whereLowerIn(query, `${table}.owner_ref`, filter.claims);
    case 'entityOwner':
      return query.whereExists(sub =>
        whereLowerIn(
          sub
            .select('peo.page_id')
            .from('page_entity_owners as peo')
            .whereRaw('?? = ??', ['peo.page_id', `${table}.id`]),
          'peo.owner_ref',
          filter.claims,
        ),
      );
    case 'grant':
      return query.whereExists(sub =>
        whereLowerIn(
          sub
            .select('pg.page_id')
            .from('page_grants as pg')
            .whereRaw('?? = ??', ['pg.page_id', `${table}.id`])
            .whereIn(
              'pg.role',
              ROLES.filter(role => isRoleAtLeast(role, filter.minRole)),
            ),
          'pg.principal_ref',
          filter.claims,
        ),
      );
    case 'published':
      return query.whereNotNull(`${table}.published_revision_id`);
    case 'public':
      return query.where(`${table}.visibility`, 'public');
    default:
      throw new Error(`Unknown page filter ${JSON.stringify(filter)}`);
  }
}

function applyCriteria(
  query: Knex.QueryBuilder,
  criteria: PermissionCriteria<PageFilter>,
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
  } else {
    applyFilter(query, criteria, table);
  }
}

/**
 * Limits a query on the pages table to the pages the access allows.
 *
 * @param table - The name or alias the pages table has in the query.
 */
export function applyPageAccess(
  query: Knex.QueryBuilder,
  access: PageAccess,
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

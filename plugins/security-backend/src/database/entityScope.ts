import { PermissionCriteria } from '@backstage/plugin-permission-common';
import { PolicyTargetKind } from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';
import { SecurityEntityAccess, SecurityEntityFilter } from '../permissions';

/** Which entities to read about. Those gone from the catalog are left out. */
export interface EntityScope {
  /** What the caller may see. Required, so that it can't be forgotten. */
  access: SecurityEntityAccess;
  entityRef?: string;
  /** This application, and what it is made of. */
  applicationRef?: string;
  /** Owned by one of these. */
  ownerRefs?: string[];
  kind?: PolicyTargetKind;
  types?: string[];
}

const lower = (values: string[]) => values.map(value => value.toLowerCase());

/** A subquery for the refs of the entities in a scope. */
export function entityRefsIn(
  knex: Knex,
  scope: EntityScope,
): Knex.QueryBuilder {
  const { access, entityRef, applicationRef, ownerRefs, kind, types } = scope;
  const query = knex('security_entities as s')
    .whereNull('s.removed_at')
    .select('s.entity_ref');
  if (access !== 'all') {
    query.where(allowed => applyCriteria(knex, allowed, access));
  }
  if (entityRef !== undefined) {
    query.where('s.entity_ref', entityRef.toLowerCase());
  }
  if (applicationRef !== undefined) {
    const ref = applicationRef.toLowerCase();
    query.where(or =>
      or
        .where('s.entity_ref', ref)
        .orWhereIn(
          's.entity_ref',
          knex('security_application_members')
            .where({ application_ref: ref })
            .select('entity_ref'),
        ),
    );
  }
  if (ownerRefs?.length) {
    whereOwnedBy(knex, query, lower(ownerRefs));
  }
  if (kind) {
    query.where('s.entity_ref', 'like', `${kind.toLowerCase()}:%`);
  }
  if (types?.length) {
    query.whereIn('s.type', lower(types));
  }
  return query;
}

function whereOwnedBy(
  knex: Knex,
  query: Knex.QueryBuilder,
  ownerRefs: string[],
) {
  query.whereIn(
    's.entity_ref',
    knex('security_entity_owners')
      .whereIn('owner_ref', ownerRefs)
      .select('entity_ref'),
  );
}

function applyCriteria(
  knex: Knex,
  query: Knex.QueryBuilder,
  criteria: PermissionCriteria<SecurityEntityFilter>,
) {
  if ('allOf' in criteria) {
    for (const part of criteria.allOf) {
      query.where(sub => applyCriteria(knex, sub, part));
    }
  } else if ('anyOf' in criteria) {
    query.where(any => {
      for (const part of criteria.anyOf) {
        any.orWhere(sub => applyCriteria(knex, sub, part));
      }
    });
  } else if ('not' in criteria) {
    query.whereNot(sub => applyCriteria(knex, sub, criteria.not));
  } else {
    whereOwnedBy(knex, query, lower(criteria.claims));
  }
}

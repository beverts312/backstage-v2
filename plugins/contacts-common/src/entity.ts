import {
  DEFAULT_NAMESPACE,
  Entity,
  isUserEntity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  COMPANY_API_VERSION,
  COMPANY_KIND,
  PEOPLE_NAMESPACE,
} from './constants';
import {
  companiesSchema,
  companySchema,
  createRelationshipsSchema,
  detailsSchema,
} from './schemas';
import { PersonSpec } from './types';

/** Whether an entity is a person: a user who can't sign in. @public */
export function isPerson(entity: Entity): boolean {
  return isUserEntity(entity) && isPeopleNamespace(entity.metadata.namespace);
}

/** Whether a ref is of someone in the namespace of people. @public */
export function isPersonRef(ref: string): boolean {
  const { kind, namespace } = parseEntityRef(ref);
  return kind.toLowerCase() === 'user' && isPeopleNamespace(namespace);
}

function isPeopleNamespace(namespace: string | undefined) {
  // Entity refs, and the permission policy, ignore case.
  return namespace?.toLowerCase() === PEOPLE_NAMESPACE;
}

/**
 * The result of {@link getPersonSpec}. Each error names the field it is about, and
 * leaves out its value.
 *
 * @public
 */
export type PersonSpecResult =
  | { success: true; data: PersonSpec }
  | { success: false; errors: string[] };

/**
 * Validates and reads the `spec.details`, `spec.companies` and
 * `spec.relationships` of a user.
 * Returns `undefined` if the entity is not a user.
 *
 * Someone who can't sign in can't be a member of groups, and only people who can't
 * sign in have relationships.
 * Either would show the name of a person on an entity that anyone can see.
 *
 * @public
 */
export function getPersonSpec(entity: Entity): PersonSpecResult | undefined {
  if (!isUserEntity(entity)) {
    return undefined;
  }
  const spec: Record<string, unknown> = entity.spec ?? {};
  const details = detailsSchema.safeParse(spec.details ?? {});
  const companies = companiesSchema.safeParse(spec.companies ?? []);
  const relationships = createRelationshipsSchema(
    entity.metadata.namespace ?? DEFAULT_NAMESPACE,
  ).safeParse(spec.relationships ?? []);

  const errors = [
    ...describe('details', details.error?.issues),
    ...describe('companies', companies.error?.issues),
    ...describe('relationships', relationships.error?.issues),
  ];
  if (isPerson(entity)) {
    if (Array.isArray(spec.memberOf) && spec.memberOf.length > 0) {
      errors.push("spec.memberOf: Must be empty for people who can't sign in");
    }
    const self = stringifyEntityRef(entity);
    if (relationships.data?.some(({ target }) => target === self)) {
      errors.push('spec.relationships: Must not be with themselves');
    }
    if (relationships.data?.some(({ metThrough }) => metThrough === self)) {
      errors.push(
        'spec.relationships: Must not have met someone through themselves',
      );
    }
  } else if (relationships.data?.length) {
    errors.push(
      `spec.relationships: Only for people who can't sign in. Add it to theirs instead`,
    );
  }

  return details.success &&
    companies.success &&
    relationships.success &&
    errors.length === 0
    ? {
        success: true,
        data: {
          details: details.data,
          companies: companies.data,
          relationships: relationships.data,
        },
      }
    : { success: false, errors };
}

/** Whether an entity is a company. @public */
export function isCompany(entity: Entity): boolean {
  return (
    entity.apiVersion === COMPANY_API_VERSION && entity.kind === COMPANY_KIND
  );
}

/** What is wrong with the `spec` of a company, by the field. @public */
export function getCompanyErrors(entity: Entity): string[] {
  const { error } = companySchema.safeParse(entity.spec ?? {});
  return describe('', error?.issues);
}

function describe(
  field: string,
  issues: { path: PropertyKey[]; message: string }[] = [],
) {
  return issues.map(
    ({ path, message }) =>
      `${['spec', field, ...path.map(String)]
        .filter(Boolean)
        .join('.')}: ${message}`,
  );
}

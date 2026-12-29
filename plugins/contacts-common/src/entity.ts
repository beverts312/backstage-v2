import {
  DEFAULT_NAMESPACE,
  Entity,
  isUserEntity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { CONTACTS_NAMESPACE } from './constants';
import { createRelationshipsSchema, detailsSchema } from './schemas';
import { Person } from './types';

/** Whether an entity is a contact: a user who can't sign in. @public */
export function isContact(entity: Entity): boolean {
  return isUserEntity(entity) && isContactsNamespace(entity.metadata.namespace);
}

/** Whether a ref is of someone in the namespace of contacts. @public */
export function isContactRef(ref: string): boolean {
  const { kind, namespace } = parseEntityRef(ref);
  return kind.toLowerCase() === 'user' && isContactsNamespace(namespace);
}

function isContactsNamespace(namespace: string | undefined) {
  // Entity refs, and the permission policy, ignore case.
  return namespace?.toLowerCase() === CONTACTS_NAMESPACE;
}

/**
 * The result of {@link getPerson}. Each error names the field it is about, and
 * leaves out its value.
 *
 * @public
 */
export type PersonResult =
  | { success: true; data: Person }
  | { success: false; errors: string[] };

/**
 * Validates and reads the `spec.details` and `spec.relationships` of a user.
 * Returns `undefined` if the entity is not a user.
 *
 * A contact can't be a member of groups, and only contacts have relationships.
 * Either would show the name of a contact on an entity that anyone can see.
 *
 * @public
 */
export function getPerson(entity: Entity): PersonResult | undefined {
  if (!isUserEntity(entity)) {
    return undefined;
  }
  const spec: Record<string, unknown> = entity.spec ?? {};
  const details = detailsSchema.safeParse(spec.details ?? {});
  const relationships = createRelationshipsSchema(
    entity.metadata.namespace ?? DEFAULT_NAMESPACE,
  ).safeParse(spec.relationships ?? []);

  const errors = [
    ...describe('details', details.error?.issues),
    ...describe('relationships', relationships.error?.issues),
  ];
  if (isContact(entity)) {
    if (Array.isArray(spec.memberOf) && spec.memberOf.length > 0) {
      errors.push('spec.memberOf: Must be empty for a contact');
    }
    const self = stringifyEntityRef(entity);
    if (relationships.data?.some(({ target }) => target === self)) {
      errors.push('spec.relationships: Must not be with themselves');
    }
  } else if (relationships.data?.length) {
    errors.push(
      `spec.relationships: Only for contacts. Add it to the contact's instead`,
    );
  }

  return details.success && relationships.success && errors.length === 0
    ? {
        success: true,
        data: { details: details.data, relationships: relationships.data },
      }
    : { success: false, errors };
}

function describe(
  field: string,
  issues: { path: PropertyKey[]; message: string }[] = [],
) {
  return issues.map(
    ({ path, message }) =>
      `${['spec', field, ...path.map(String)].join('.')}: ${message}`,
  );
}

import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';
import {
  CONTACTS_NAMESPACE,
  getPerson,
  isContact,
  RELATIONSHIP_INVERSES,
  RELATIONSHIP_RELATIONS,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';

const TYPES = Object.keys(RELATIONSHIP_RELATIONS) as RelationshipType[];

/** Someone that the user of the page has a relationship with. */
export interface RelatedPerson {
  ref: string;
  /** What they are to the user. */
  type: RelationshipType;
  /** What `other` means. */
  label?: string;
  /** What the user is to them, for an `other` that is only written there. */
  inverseLabel?: string;
  /** Unless they aren't in the catalog, or the user may not see them. */
  entity?: Entity;
}

/**
 * The people a user has relationships with, in the order of the types.
 *
 * A contact has relations to them. Others don't, as everyone would see the
 * contact's name there. For them, this asks the catalog for contacts that have
 * a relation to them, and it only gives those that whoever asks may see.
 */
export async function getRelatedPeople(
  entity: Entity,
  catalogApi: CatalogApi,
): Promise<RelatedPerson[]> {
  const people = isContact(entity)
    ? await ofContact(entity, catalogApi)
    : await ofOther(entity, catalogApi);
  return people.sort(
    (a, b) =>
      TYPES.indexOf(a.type) - TYPES.indexOf(b.type) ||
      a.ref.localeCompare(b.ref),
  );
}

async function ofContact(entity: Entity, catalogApi: CatalogApi) {
  const related = TYPES.flatMap(type =>
    getTargets(entity, type).map(ref => ({ ref, type })),
  );
  if (related.length === 0) {
    return [];
  }
  const { items } = await catalogApi.getEntitiesByRefs({
    entityRefs: related.map(({ ref }) => ref),
  });
  const self = stringifyEntityRef(entity);
  return related.map(({ ref, type }, index): RelatedPerson => {
    const other = items[index];
    const label = getOtherLabel(entity, type, ref);
    return {
      ref,
      type,
      label,
      inverseLabel:
        label || !other ? undefined : getOtherLabel(other, type, self),
      entity: other,
    };
  });
}

async function ofOther(entity: Entity, catalogApi: CatalogApi) {
  const self = stringifyEntityRef(entity);
  const { items } = await catalogApi.getEntities({
    filter: TYPES.map(type => ({
      kind: 'user',
      'metadata.namespace': CONTACTS_NAMESPACE,
      [`relations.${RELATIONSHIP_RELATIONS[type]}`]: self,
    })),
  });
  return items.flatMap(contact =>
    TYPES.filter(type => getTargets(contact, type).includes(self)).map(
      (type): RelatedPerson => ({
        ref: stringifyEntityRef(contact),
        type: RELATIONSHIP_INVERSES[type],
        inverseLabel: getOtherLabel(contact, type, self),
        entity: contact,
      }),
    ),
  );
}

/** Whom an entity has the relation of a type to. */
function getTargets(entity: Entity, type: RelationshipType) {
  return (entity.relations ?? [])
    .filter(relation => relation.type === RELATIONSHIP_RELATIONS[type])
    .map(relation => relation.targetRef);
}

/** The label of `other`, which isn't in the relation. */
function getOtherLabel(entity: Entity, type: RelationshipType, target: string) {
  const person = type === 'other' ? getPerson(entity) : undefined;
  return person?.success
    ? person.data.relationships.find(
        r => r.type === 'other' && r.target === target,
      )?.label
    : undefined;
}

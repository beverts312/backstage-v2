import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';
import {
  combineRelationships,
  PEOPLE_NAMESPACE,
  getPersonSpec,
  isPerson,
  RELATIONSHIP_INVERSES,
  Relationship,
  RELATIONSHIP_RELATIONS,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';

/** In the order to show them. */
export const TYPES = Object.keys(RELATIONSHIP_RELATIONS) as RelationshipType[];

/** What is written about a relationship, besides with whom it is. */
export type RelationshipProperties = Omit<Relationship, 'type' | 'target'>;

/** Without the label, which is only right in one direction. */
export type SharedProperties = Omit<RelationshipProperties, 'label'>;

/** Someone that the user of the page has a relationship with. */
export interface RelatedPerson extends SharedProperties {
  ref: string;
  /** What they are to the user. */
  type: RelationshipType;
  /** What `other` means. */
  label?: string;
  /** What the user is to them, for an `other` that is only written there. */
  inverseLabel?: string;
  /** Unless they aren't in the catalog, or the user may not see them. */
  entity?: Entity;
  /** Whom they met through, likewise. */
  metThroughEntity?: Entity;
}

/**
 * The people a user has relationships with, in the order of the types.
 *
 * A person has relations to them. Others don't, as everyone would see the
 * person's name there. For them, this asks the catalog for people that have
 * a relation to them, and it only gives those that whoever asks may see.
 */
export async function getRelatedPeople(
  entity: Entity,
  catalogApi: CatalogApi,
): Promise<RelatedPerson[]> {
  const people = isPerson(entity)
    ? await ofPerson(entity, catalogApi)
    : await ofOther(entity, catalogApi);
  const through = [...new Set(people.flatMap(p => p.metThrough ?? []))];
  if (through.length > 0) {
    const { items } = await catalogApi.getEntitiesByRefs({
      entityRefs: through,
    });
    for (const person of people) {
      if (person.metThrough) {
        person.metThroughEntity = items[through.indexOf(person.metThrough)];
      }
    }
  }
  return people.sort(
    (a, b) =>
      TYPES.indexOf(a.type) - TYPES.indexOf(b.type) ||
      a.ref.localeCompare(b.ref),
  );
}

async function ofPerson(entity: Entity, catalogApi: CatalogApi) {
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
    // It can be written in both, or only in the other one.
    const { label, ...own } = getProperties(entity, type, ref);
    const { label: otherLabel, ...others } = other
      ? getProperties(other, RELATIONSHIP_INVERSES[type], self)
      : {};
    return {
      ...combineRelationships(own, others),
      ref,
      type,
      label,
      inverseLabel: label ? undefined : otherLabel,
      entity: other,
    };
  });
}

async function ofOther(entity: Entity, catalogApi: CatalogApi) {
  const self = stringifyEntityRef(entity);
  const { items } = await catalogApi.getEntities({
    filter: TYPES.map(type => ({
      kind: 'user',
      'metadata.namespace': PEOPLE_NAMESPACE,
      [`relations.${RELATIONSHIP_RELATIONS[type]}`]: self,
    })),
  });
  return items.flatMap(person =>
    TYPES.filter(type => getTargets(person, type).includes(self)).map(
      (type): RelatedPerson => {
        const { label, ...shared } = getProperties(person, type, self);
        return {
          ...shared,
          ref: stringifyEntityRef(person),
          type: RELATIONSHIP_INVERSES[type],
          inverseLabel: label,
          entity: person,
        };
      },
    ),
  );
}

/** Whom an entity has the relation of a type to. */
export function getTargets(entity: Entity, type: RelationshipType) {
  return (entity.relations ?? [])
    .filter(relation => relation.type === RELATIONSHIP_RELATIONS[type])
    .map(relation => relation.targetRef);
}

/** What a person says about a relationship, which isn't in the relation. */
export function getProperties(
  entity: Entity,
  type: RelationshipType,
  target: string,
): RelationshipProperties {
  const person = isPerson(entity) ? getPersonSpec(entity) : undefined;
  const relationship = person?.success
    ? person.data.relationships.find(
        r => r.type === type && r.target === target,
      )
    : undefined;
  if (!relationship) {
    return {};
  }
  const { type: _type, target: _target, ...properties } = relationship;
  return properties;
}

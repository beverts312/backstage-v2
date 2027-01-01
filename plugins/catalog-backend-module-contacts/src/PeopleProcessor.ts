import {
  Entity,
  getCompoundEntityRef,
  parseEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import {
  CatalogProcessor,
  CatalogProcessorEmit,
  LocationSpec,
  processingResult,
} from '@backstage/plugin-catalog-node';
import {
  COMPANY_RELATION,
  PEOPLE_NAMESPACE,
  RELATIONSHIP_INVERSES,
  RELATIONSHIP_RELATIONS,
  getPersonSpec,
  isPerson,
  isPersonRef,
} from '@beverts312/backstage-plugin-contacts-common';

/**
 * The places plugin's annotation, LOCATED_IN_ANNOTATION. It would put a relation
 * to the person on the place.
 */
const LOCATED_IN_ANNOTATION = 'places.beverts312.io/located-in';

/**
 * Checks the details and relationships of users, and that those who can't sign in
 * stay private.
 * Relates each of them to the people in their `spec.relationships`, and those
 * back to the person if they can't sign in either. Also relates users to their companies.
 *
 * @public
 */
export class PeopleProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'PeopleProcessor';
  }

  /** Not `validateEntityKind`, which doesn't get the location. */
  async preProcessEntity(
    entity: Entity,
    location: LocationSpec,
  ): Promise<Entity> {
    const person = getPersonSpec(entity);
    if (!person) {
      return entity;
    }
    const errors = person.success ? [] : [...person.errors];
    if (isPerson(entity)) {
      if (entity.metadata.annotations?.[LOCATED_IN_ANNOTATION] !== undefined) {
        errors.push(
          `metadata.annotations.${LOCATED_IN_ANNOTATION}: Not for people who can't sign in`,
        );
      }
    } else if (isInPeopleFolder(location)) {
      errors.push(
        `metadata.namespace: Must be ${PEOPLE_NAMESPACE} in the folder ${PEOPLE_NAMESPACE}, or anyone can see them`,
      );
    }
    if (errors.length > 0) {
      throw new InputError(`Invalid person: ${errors.join('; ')}`);
    }
    return entity;
  }

  async postProcessEntity(
    entity: Entity,
    _location: LocationSpec,
    emit: CatalogProcessorEmit,
  ): Promise<Entity> {
    const person = getPersonSpec(entity);
    if (!person?.success) {
      return entity;
    }
    const self = getCompoundEntityRef(entity);
    // Only from them, as everyone can see companies. Someone can be there twice.
    const companies = person.data.companies.map(({ company }) => company);
    for (const company of new Set(companies)) {
      emit(
        processingResult.relation({
          source: self,
          type: COMPANY_RELATION,
          target: parseEntityRef(company),
        }),
      );
    }
    // None for those who can sign in, who have no valid spec with any.
    for (const { type, target } of person.data.relationships) {
      const other = parseEntityRef(target);
      emit(
        processingResult.relation({
          source: self,
          type: RELATIONSHIP_RELATIONS[type],
          target: other,
        }),
      );
      // Anyone can see other users, and would see the person's name there.
      if (isPersonRef(target)) {
        emit(
          processingResult.relation({
            source: other,
            type: RELATIONSHIP_RELATIONS[RELATIONSHIP_INVERSES[type]],
            target: self,
          }),
        );
      }
    }
    return entity;
  }
}

/** Whether it is a file in a folder called `people`. */
function isInPeopleFolder({ target }: LocationSpec): boolean {
  return target.split(/[?#]/)[0].split(/[\\/]/).at(-2) === PEOPLE_NAMESPACE;
}

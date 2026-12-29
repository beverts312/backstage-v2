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
  CONTACTS_NAMESPACE,
  RELATIONSHIP_INVERSES,
  RELATIONSHIP_RELATIONS,
  getPerson,
  isContact,
  isContactRef,
} from '@beverts312/backstage-plugin-contacts-common';

/**
 * The places plugin's annotation, LOCATED_IN_ANNOTATION. It would put a relation
 * to the contact on the place.
 */
const LOCATED_IN_ANNOTATION = 'places.beverts312.io/located-in';

/**
 * Checks the details and relationships of users, and that contacts stay private.
 * Relates each contact to the people in their `spec.relationships`, and those
 * back to the contact if they are contacts too.
 *
 * @public
 */
export class ContactsProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'ContactsProcessor';
  }

  /** Not `validateEntityKind`, which doesn't get the location. */
  async preProcessEntity(
    entity: Entity,
    location: LocationSpec,
  ): Promise<Entity> {
    const person = getPerson(entity);
    if (!person) {
      return entity;
    }
    const errors = person.success ? [] : [...person.errors];
    if (isContact(entity)) {
      if (entity.metadata.annotations?.[LOCATED_IN_ANNOTATION] !== undefined) {
        errors.push(
          `metadata.annotations.${LOCATED_IN_ANNOTATION}: Not for contacts`,
        );
      }
    } else if (isInContactsFolder(location)) {
      errors.push(
        `metadata.namespace: Must be ${CONTACTS_NAMESPACE} in the folder ${CONTACTS_NAMESPACE}, or anyone can see them`,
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
    const person = isContact(entity) ? getPerson(entity) : undefined;
    if (!person?.success) {
      return entity;
    }
    const self = getCompoundEntityRef(entity);
    for (const { type, target } of person.data.relationships) {
      const other = parseEntityRef(target);
      emit(
        processingResult.relation({
          source: self,
          type: RELATIONSHIP_RELATIONS[type],
          target: other,
        }),
      );
      // Anyone can see other users, and would see the contact's name there.
      if (isContactRef(target)) {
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

/** Whether it is a file in a folder called `contacts`. */
function isInContactsFolder({ target }: LocationSpec): boolean {
  return target.split(/[?#]/)[0].split(/[\\/]/).at(-2) === CONTACTS_NAMESPACE;
}

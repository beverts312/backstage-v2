import { Entity, isUserEntity } from '@backstage/catalog-model';
import {
  getPersonSpec,
  isPerson,
  PersonCompany,
  PersonDetails,
  SOCIAL_LINK_TYPE,
} from '@beverts312/backstage-plugin-contacts-common';

/** The details of a user, if there are any that the card shows. */
export function getShownDetails(entity: Entity): PersonDetails | undefined {
  const person = getPersonSpec(entity);
  if (!person?.success) {
    return undefined;
  }
  const { birthday, location, company, title, phones } = person.data.details;
  return birthday || location || company || title || phones.length > 0
    ? person.data.details
    : undefined;
}

/** Where a user works or worked. */
export function getCompanies(entity: Entity): PersonCompany[] {
  const person = getPersonSpec(entity);
  return person?.success ? person.data.companies : [];
}

/** People always have the card, which has their email address and edit link. */
export const hasDetails = (entity: Entity) =>
  isPerson(entity) ||
  getShownDetails(entity) !== undefined ||
  getCompanies(entity).length > 0;

/** Whether a user has social profiles. */
export const hasProfiles = (entity: Entity) =>
  isUserEntity(entity) &&
  Boolean(entity.metadata.links?.some(link => link.type === SOCIAL_LINK_TYPE));

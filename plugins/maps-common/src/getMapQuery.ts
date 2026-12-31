import { Entity } from '@backstage/catalog-model';
import {
  getPerson,
  isContact,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  addressLines,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';

/**
 * The address of a building or the location of a contact, which is all that Google gets to
 * know about it. `undefined` for anything that isn't shown on a map.
 *
 * @public
 */
export function getMapQuery(
  entity: Entity,
  options: { contacts: boolean },
): string | undefined {
  if (isContact(entity)) {
    const person = options.contacts ? getPerson(entity) : undefined;
    return person?.success
      ? person.data.details.location?.trim() || undefined
      : undefined;
  }
  const place = getPlaceSpec(entity);
  if (!place?.success || place.data.type !== 'building') {
    return undefined;
  }
  return addressLines(place.data.address ?? {}).join(', ') || undefined;
}

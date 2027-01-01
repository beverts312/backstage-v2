import { Entity } from '@backstage/catalog-model';
import {
  getPersonSpec,
  isPerson,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  addressLines,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';

/**
 * The address of a building or the location of a person, which is all that Google gets to
 * know about it. `undefined` for anything that isn't shown on a map.
 *
 * @public
 */
export function getMapQuery(
  entity: Entity,
  options: { people: boolean },
): string | undefined {
  if (isPerson(entity)) {
    const person = options.people ? getPersonSpec(entity) : undefined;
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

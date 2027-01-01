import { Entity } from '@backstage/catalog-model';
import {
  getPersonSpec,
  isPerson,
} from '@beverts312/backstage-plugin-contacts-common';
import {
  getMediaAssetLocation,
  getMediaAssetSpec,
  isMediaAsset,
} from '@beverts312/backstage-plugin-media-common';
import {
  addressLines,
  getPlaceSpec,
} from '@beverts312/backstage-plugin-places-common';

/** To about 10 cm, which also keeps tiny numbers from being written as `1e-7`. */
const toDegrees = (value: number) => String(Number(value.toFixed(6)));

/**
 * The address of a building, the location of a person, or the coordinates of a media asset,
 * which is all that Google gets to know about it. `undefined` for anything that isn't shown on a map.
 *
 * @public
 */
export function getMapQuery(
  entity: Entity,
  options: { people: boolean; media?: boolean },
): string | undefined {
  if (isPerson(entity)) {
    const person = options.people ? getPersonSpec(entity) : undefined;
    return person?.success
      ? person.data.details.location?.trim() || undefined
      : undefined;
  }
  if (isMediaAsset(entity)) {
    const asset = options.media ? getMediaAssetSpec(entity) : undefined;
    const found = asset?.success
      ? getMediaAssetLocation(asset.data)
      : undefined;
    return (
      found &&
      [found.location.latitude, found.location.longitude]
        .map(toDegrees)
        .join(', ')
    );
  }
  const place = getPlaceSpec(entity);
  if (!place?.success || place.data.type !== 'building') {
    return undefined;
  }
  return addressLines(place.data.address ?? {}).join(', ') || undefined;
}

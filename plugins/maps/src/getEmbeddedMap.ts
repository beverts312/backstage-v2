import { Entity } from '@backstage/catalog-model';
import { ConfigApi } from '@backstage/frontend-plugin-api';
import { getMapQuery } from '@beverts312/backstage-plugin-maps-common';

/** The map of an entity, or `undefined` if it has none or the config doesn't allow it. */
export function getEmbeddedMap(entity: Entity, config: ConfigApi) {
  const key = config.getOptionalString('maps.embed.apiKey');
  const query =
    key &&
    getMapQuery(entity, {
      people: config.getOptionalBoolean('maps.people.enabled') ?? false,
      media: config.getOptionalBoolean('maps.media.enabled') ?? false,
    });
  if (!key || !query) {
    return undefined;
  }
  // Without a zoom, Google picks one that fits what it finds.
  const params = new URLSearchParams({ key, q: query });
  return {
    query,
    url: `https://www.google.com/maps/embed/v1/place?${params}`,
  };
}

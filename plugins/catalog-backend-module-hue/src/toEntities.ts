import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  HUE_PROVIDER_ID,
  HueResource,
  toHueDevice,
} from '@beverts312/backstage-plugin-hue-node';
import { DEVICE_KIND } from '@beverts312/backstage-plugin-smart-home-common';
import { createDeviceEntity } from '@beverts312/backstage-plugin-smart-home-node';

/**
 * From the Hue ID, so that it stays the same when something is renamed. The
 * last part of an ID is 48 random bits, which is plenty to tell them apart.
 * A plug has the name of a light, as that is what it is to a bridge.
 */
function nameOf({ bridge, resourceId, type }: HueResource): string {
  if (type === 'bridge') {
    return `hue-bridge-${bridge}`;
  }
  return `hue-${type === 'plug' ? 'light' : type}-${resourceId
    .split('-')
    .pop()}`;
}

const refOf = (resource: HueResource) =>
  stringifyEntityRef({ kind: DEVICE_KIND, name: nameOf(resource) });

function dependenciesOf(resource: HueResource, all: HueResource[]) {
  if (resource.type === 'bridge') {
    return [];
  }
  return all.filter(other =>
    resource.lights
      ? resource.lights.includes(other.resourceId)
      : other.type === 'bridge',
  );
}

/**
 * The entities for everything on one bridge. They say what there is, not
 * whether it is on, so using the lights does not change them.
 */
export function toEntities(resources: HueResource[], owner: string): Entity[] {
  return resources.map(resource => {
    const { bridge, product } = resource;
    return createDeviceEntity({
      entityName: nameOf(resource),
      provider: HUE_PROVIDER_ID,
      vendor: 'Philips Hue',
      device: toHueDevice(resource),
      owner,
      location: `hue:${bridge}`,
      ...(product && { description: `${product.name} (${product.modelId})` }),
      dependsOn: dependenciesOf(resource, resources).map(refOf),
    });
  });
}

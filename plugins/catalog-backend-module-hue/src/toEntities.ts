import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  HUE_BRIDGE_ANNOTATION,
  HUE_RESOURCE_ID_ANNOTATION,
  HueResource,
} from '@beverts312/backstage-plugin-hue-common';

/**
 * From the Hue ID, so that it stays the same when something is renamed. The
 * last part of an ID is 48 random bits, which is plenty to tell them apart.
 */
const nameOf = ({ bridge, resourceId, type }: HueResource) =>
  type === 'bridge'
    ? `hue-bridge-${bridge}`
    : `hue-${type}-${resourceId.split('-').pop()}`;

const refOf = (resource: HueResource) =>
  stringifyEntityRef({ kind: 'Resource', name: nameOf(resource) });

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
    const { bridge, resourceId, type, name, product } = resource;
    const location = `hue:${bridge}`;
    const dependsOn = dependenciesOf(resource, resources).map(refOf).sort();
    return {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: nameOf(resource),
        title: name.trim() || nameOf(resource),
        ...(product
          ? { description: `${product.name} (${product.modelId})` }
          : {}),
        annotations: {
          [ANNOTATION_LOCATION]: location,
          [ANNOTATION_ORIGIN_LOCATION]: location,
          [HUE_BRIDGE_ANNOTATION]: bridge,
          [HUE_RESOURCE_ID_ANNOTATION]: resourceId,
        },
      },
      spec: {
        type: `hue-${type}`,
        owner,
        ...(dependsOn.length ? { dependsOn } : {}),
      },
    };
  });
}

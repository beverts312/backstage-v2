import {
  Entity,
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
} from '@backstage/catalog-model';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';

const isRelated = (entity: Entity, types: string[], kinds: string[]) =>
  (entity.relations ?? []).some(
    ({ type, targetRef }) =>
      types.includes(type) &&
      kinds.includes(targetRef.split(':')[0].toLocaleLowerCase('en-US')),
  );

/**
 * Whether the entity is a cloud resource, or a system or component that can
 * lead to some. A filter only has the entity to go by, not what it is related
 * to: neither what type of resource that is, nor what the components of a
 * system use. So this can be true for one that turns out to use none.
 */
export function mayUseCloudResources(entity: Entity): boolean {
  switch (entity.kind.toLocaleLowerCase('en-US')) {
    case 'system':
      return isRelated(entity, [RELATION_HAS_PART], ['component', 'resource']);
    case 'component':
      return (
        isRelated(entity, [RELATION_DEPENDS_ON], ['component', 'resource']) ||
        isRelated(entity, [RELATION_HAS_PART], ['component'])
      );
    default:
      return isCloudResource(entity);
  }
}

/**
 * Whether the entity is an identity that says who may act as it or what it can
 * access, or a cloud resource that an identity may have access to. What uses a
 * resource can also be something else, which a filter can't tell.
 */
export function mayHaveAccess(entity: Entity): boolean {
  if (!isCloudResource(entity)) {
    return false;
  }
  const { type, trustedBy, access } = entity.spec as Record<string, unknown>;
  return (
    (type === 'identity' && !!(trustedBy || access)) ||
    isRelated(entity, [RELATION_DEPENDENCY_OF], ['resource'])
  );
}

/**
 * Whether there may be cloud resources right next to the entity. Not for
 * accounts and networks: they have too many, and a topology.
 */
export function hasNeighborhood(entity: Entity): boolean {
  if (isCloudResource(entity)) {
    return !['account', 'network'].includes(entity.spec.type);
  }
  switch (entity.kind.toLocaleLowerCase('en-US')) {
    case 'system':
      return isRelated(entity, [RELATION_HAS_PART], ['resource']);
    case 'component':
      return isRelated(entity, [RELATION_DEPENDS_ON], ['resource']);
    default:
      return false;
  }
}

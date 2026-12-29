import {
  Entity,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
} from '@backstage/catalog-model';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * Whether the entity is a cloud resource, or a system or component that can
 * lead to some. A filter only has the entity to go by, not what it is related
 * to: neither what type of resource that is, nor what the components of a
 * system use. So this can be true for one that turns out to use none.
 */
export function mayUseCloudResources(entity: Entity): boolean {
  const isRelated = (types: string[], kinds: string[]) =>
    (entity.relations ?? []).some(
      ({ type, targetRef }) =>
        types.includes(type) &&
        kinds.includes(targetRef.split(':')[0].toLocaleLowerCase('en-US')),
    );
  switch (entity.kind.toLocaleLowerCase('en-US')) {
    case 'system':
      return isRelated([RELATION_HAS_PART], ['component', 'resource']);
    case 'component':
      return (
        isRelated([RELATION_DEPENDS_ON], ['component', 'resource']) ||
        isRelated([RELATION_HAS_PART], ['component'])
      );
    default:
      return isCloudResource(entity);
  }
}

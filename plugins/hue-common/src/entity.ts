import { Entity } from '@backstage/catalog-model';
import { HueTargetRef } from './types';

/** The name of the entity's bridge in `hue.bridges`. @public */
export const HUE_BRIDGE_ANNOTATION = 'hue.beverts312.io/bridge';

/** The entity's Hue ID. @public */
export const HUE_RESOURCE_ID_ANNOTATION = 'hue.beverts312.io/resource-id';

/** The `spec.type` of entities whose lights can be controlled. */
const CONTROLLABLE_TYPES = ['hue-light', 'hue-room', 'hue-zone'];

/**
 * The Hue resource that an entity stands for, if its annotations say so.
 *
 * @public
 */
export function getHueTarget(entity: Entity): HueTargetRef | undefined {
  const bridge = entity.metadata.annotations?.[HUE_BRIDGE_ANNOTATION];
  const resourceId = entity.metadata.annotations?.[HUE_RESOURCE_ID_ANNOTATION];
  return bridge && resourceId ? { bridge, resourceId } : undefined;
}

/**
 * Whether an entity is a Hue light, room or zone, so has lights to control.
 *
 * @public
 */
export function isHueControllable(entity: Entity): boolean {
  return (
    entity.kind.toLocaleLowerCase('en-US') === 'resource' &&
    CONTROLLABLE_TYPES.includes(String(entity.spec?.type)) &&
    getHueTarget(entity) !== undefined
  );
}

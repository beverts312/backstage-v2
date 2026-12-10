import { Entity } from '@backstage/catalog-model';
import { z } from 'zod';
import { CloudResourceSpec, cloudResourceSchemas } from './schemas';
import { CloudResourceType, isCloudResourceType } from './types';

/**
 * Whether the entity is a `Resource` with one of the cloud resource types.
 *
 * @public
 */
export function isCloudResource(
  entity: Entity,
): entity is Entity & { spec: { type: CloudResourceType } } {
  return entity.kind === 'Resource' && isCloudResourceType(entity.spec?.type);
}

/**
 * The result of {@link getCloudResourceSpec}.
 *
 * @public
 */
export type CloudResourceSpecResult =
  | { success: true; data: CloudResourceSpec }
  | { success: false; error: z.ZodError };

/**
 * Parse the spec of a cloud resource against the schema for its type. Returns
 * `undefined` when the entity is not a cloud resource, and the validation
 * error when it is but its fields are invalid.
 *
 * @public
 */
export function getCloudResourceSpec(
  entity: Entity,
): CloudResourceSpecResult | undefined {
  if (!isCloudResource(entity)) {
    return undefined;
  }
  const result = cloudResourceSchemas[entity.spec.type].safeParse(entity.spec);
  return result.success
    ? { success: true, data: result.data as CloudResourceSpec }
    : { success: false, error: result.error };
}

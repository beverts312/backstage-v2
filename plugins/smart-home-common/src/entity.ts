import {
  DEFAULT_NAMESPACE,
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { z } from 'zod';
import {
  DEVICE_API_VERSION,
  DEVICE_CAPABILITIES,
  DEVICE_KIND,
  DEVICE_TYPES,
  DeviceCapability,
  DeviceType,
} from './constants';
import { Measure, MEASURES } from './sensor';

/** The `spec` of a device, as {@link getDeviceSpec} gives it. @public */
export interface DeviceSpec {
  type: DeviceType;
  /** Entity ref, as `kind:namespace/name`. */
  owner: string;
  /** Entity ref, as `kind:namespace/name`. */
  system?: string;
  /** The ID of the provider that connects to it, such as `hue`. */
  provider: string;
  /** The provider's own ID of the device. */
  deviceId: string;
  /** Who makes it, such as `Philips Hue`. */
  vendor?: string;
  model?: string;
  /**
   * What it can do, for filters and to know what to show. What someone may do
   * with it is decided by what its provider says.
   */
  capabilities: DeviceCapability[];
  /** What it measures. Empty unless `sensor` is one of its capabilities. */
  measures: Measure[];
  /** Entity refs, as `kind:namespace/name`. */
  dependsOn: string[];
  /** What must never be switched: all of it, or these outlets, from 1. */
  protected: boolean | number[];
}

/** Whether an entity is a `Device`. Its `spec` may be invalid. @public */
export function isDevice(entity: Entity): boolean {
  return (
    entity.apiVersion === DEVICE_API_VERSION && entity.kind === DEVICE_KIND
  );
}

const PROVIDER_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Whether something can be the ID of a provider: up to 24 lowercase letters,
 * digits and dashes.
 *
 * @public
 */
export const isDeviceProviderId = (value: string) =>
  value.length <= 24 && PROVIDER_ID.test(value);

const text = z.string().trim().min(1);

const refSchema = (defaultKind: string, defaultNamespace: string) =>
  z.string().transform((value, ctx) => {
    try {
      return stringifyEntityRef(
        parseEntityRef(value, { defaultKind, defaultNamespace }),
      );
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: `Invalid entity reference: ${(error as Error).message}`,
      });
      return z.NEVER;
    }
  });

const oneOf = <const T extends readonly string[]>(values: T) =>
  z.enum(values, { error: `Must be one of ${values.join(', ')}` });

/** Each once and in the same order, so that a vendor's order doesn't matter. */
const setOf = <const T extends readonly string[]>(values: T) =>
  z
    .array(oneOf(values))
    .transform(items =>
      values.filter((value): value is T[number] =>
        (items as string[]).includes(value),
      ),
    );

const PROTECTED = 'Must be true, false or a list of outlet numbers, from 1';

/** Not a union, whose errors don't say what is wrong. */
const protectedSchema = z.unknown().transform((value, ctx) => {
  if (typeof value === 'boolean') {
    return value;
  }
  if (
    Array.isArray(value) &&
    value.length &&
    value.every(item => Number.isInteger(item) && item >= 1)
  ) {
    return value as number[];
  }
  ctx.addIssue({ code: 'custom', message: PROTECTED });
  return z.NEVER;
});

/** Strict, so that a misspelled `protected` is an error rather than ignored. */
const createSpecSchema = (namespace: string) =>
  z
    .strictObject({
      type: oneOf(DEVICE_TYPES),
      owner: refSchema('group', namespace),
      system: refSchema('system', namespace).optional(),
      provider: z
        .string()
        .refine(
          isDeviceProviderId,
          'Must be up to 24 lowercase letters, digits and dashes',
        ),
      deviceId: z
        .string()
        .refine(
          value => value !== '' && value === value.trim(),
          'Must not be empty, or start or end with a space',
        ),
      vendor: text.optional(),
      model: text.optional(),
      capabilities: setOf(DEVICE_CAPABILITIES),
      measures: setOf(MEASURES).default([]),
      dependsOn: z.array(refSchema(DEVICE_KIND, namespace)).default([]),
      protected: protectedSchema.optional(),
    })
    .superRefine((spec, ctx) => {
      const isSensor = spec.capabilities.includes('sensor');
      if (isSensor !== spec.measures.length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['measures'],
          message: isSensor
            ? `Required for a sensor: any of ${MEASURES.join(', ')}`
            : 'Only for a device with the capability sensor',
        });
      }
      if (
        Array.isArray(spec.protected) &&
        !spec.capabilities.includes('switch')
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['protected'],
          message: 'Outlets are only for a device with the capability switch',
        });
      }
    })
    .transform(
      (spec): DeviceSpec => ({ ...spec, protected: spec.protected ?? false }),
    );

/**
 * What protected a Kasa device before it was a `Device`. It must not be taken for one
 * that isn't protected.
 */
const OLD_PROTECTED_ANNOTATION = 'kasa.beverts312.io/protected';

/**
 * The result of {@link getDeviceSpec}. Each error names the field it is about.
 *
 * @public
 */
export type DeviceSpecResult =
  | { success: true; data: DeviceSpec }
  | { success: false; errors: string[] };

/**
 * Validates and reads the `spec` of a device. Returns `undefined` if the entity
 * is not a `Device`.
 *
 * Entity refs become `kind:namespace/name`, with the entity's own namespace if
 * they have none. Those in `dependsOn` are of devices if they have no kind.
 *
 * @public
 */
export function getDeviceSpec(entity: Entity): DeviceSpecResult | undefined {
  if (!isDevice(entity)) {
    return undefined;
  }
  if (entity.metadata.annotations?.[OLD_PROTECTED_ANNOTATION] !== undefined) {
    return {
      success: false,
      errors: [
        `metadata.annotations.${OLD_PROTECTED_ANNOTATION}: Not used any more. Set spec.protected instead, to true or a list of outlet numbers`,
      ],
    };
  }
  const result = createSpecSchema(
    entity.metadata.namespace ?? DEFAULT_NAMESPACE,
  ).safeParse(entity.spec);
  return result.success
    ? { success: true, data: result.data }
    : {
        success: false,
        errors: result.error.issues.map(
          ({ path, message }) => `${['spec', ...path].join('.')}: ${message}`,
        ),
      };
}

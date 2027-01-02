import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import { getArea } from './geometry';
import { Point } from './types';

const text = z.string().trim().min(1);
const length = z.number().positive();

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

const positionSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number().nonnegative().optional(),
});
const TOO_FEW_POINTS = 'Must have at least three points';
const ON_ONE_LINE = 'Must not all be on one line';

const pointSchema = z.strictObject({ x: z.number(), y: z.number() });
const openingSchema = z
  .strictObject({
    type: z.enum(['door', 'window']),
    from: pointSchema,
    to: pointSchema,
  })
  .refine(({ from, to }) => from.x !== to.x || from.y !== to.y, {
    path: ['to'],
    message: 'Must not be the same as from',
  });

/** Where something is in a place, and how big it is. */
const measuredItemShape = {
  position: positionSchema.optional(),
  size: z.strictObject({ width: length, depth: length }).optional(),
  rotation: z.number().optional(),
};

/** Reports each value that was in the list before, at `path` in its item. */
function checkUnique(
  values: string[],
  ctx: z.RefinementCtx,
  list: string,
  path: string,
) {
  values.forEach((value, i) => {
    if (values.indexOf(value) !== i) {
      ctx.addIssue({
        code: 'custom',
        path: [list, i, path],
        message: `Duplicate: ${value}`,
      });
    }
  });
}

/** For things of a building, which are on one of its floors. */
function checkFloors(
  floorIds: string[],
  items: { floor?: string; position?: Point }[],
  ctx: z.RefinementCtx,
  list: string,
) {
  items.forEach(({ floor, position }, i) => {
    const path = [list, i, 'floor'];
    if (floor !== undefined && !floorIds.includes(floor)) {
      ctx.addIssue({
        code: 'custom',
        path,
        message: `Not one of the building's floors: ${floor}`,
      });
    } else if (floor === undefined && position) {
      ctx.addIssue({
        code: 'custom',
        path,
        message: 'Required for an item with a position',
      });
    }
  });
}

function checkOpenings(
  { outline, openings }: { outline?: Point[]; openings: unknown[] },
  ctx: z.RefinementCtx,
) {
  if (openings.length && !outline) {
    ctx.addIssue({
      code: 'custom',
      path: ['outline'],
      message: 'Required for a room with openings',
    });
  }
}

/** Each names the field it is about, from `root`. */
export const formatIssues = (root: string, error: z.ZodError) =>
  error.issues.map(
    ({ path, message }) => `${[root, ...path].join('.')}: ${message}`,
  );

/**
 * The schema for each `spec.type`. They are strict, so a misspelled field is
 * an error rather than ignored. They have no measurements, which are in the
 * layout of a place.
 *
 * @param namespace - The entity's own, for refs that don't have one.
 */
export function createPlaceSchemas(namespace: string) {
  const contents = z
    .array(z.strictObject({ ref: refSchema('resource', namespace) }))
    .default([]);
  const checkContents = (items: { ref: string }[], ctx: z.RefinementCtx) =>
    checkUnique(
      items.map(({ ref }) => ref),
      ctx,
      'contents',
      'ref',
    );
  const commonShape = {
    owner: refSchema('group', namespace),
    category: text.optional(),
  };

  const building = z
    .strictObject({
      type: z.literal('building'),
      ...commonShape,
      address: z
        .strictObject({
          street: text.optional(),
          city: text.optional(),
          region: text.optional(),
          postalCode: text.optional(),
          country: text.optional(),
        })
        .optional(),
      floors: z
        .array(z.strictObject({ id: text, title: text.optional() }))
        .default([]),
      contents,
    })
    .superRefine((spec, ctx) => {
      checkUnique(
        spec.floors.map(({ id }) => id),
        ctx,
        'floors',
        'id',
      );
      checkContents(spec.contents, ctx);
    })
    .transform(spec => ({ ...spec, units: 'm' as const }));

  /** Of what is part of a building. */
  const partShape = {
    ...commonShape,
    parent: refSchema('place', namespace).refine(
      ref => ref.startsWith('place:'),
      'Must be a Place',
    ),
    floor: text.optional(),
    contents,
  };

  const room = z
    .strictObject({ type: z.literal('room'), ...partShape })
    .superRefine((spec, ctx) => checkContents(spec.contents, ctx))
    .transform(spec => ({ ...spec, openings: [] }));

  const outdoor = z
    .strictObject({ type: z.literal('outdoor'), ...partShape })
    .superRefine((spec, ctx) => checkContents(spec.contents, ctx));

  return { building, room, outdoor };
}

/**
 * The schema for the layout of each type of place.
 *
 * @param namespace - The place's own, for refs that don't have one.
 * @param floorIds - Those that a building has.
 */
export function createLayoutSchemas(namespace: string, floorIds: string[]) {
  const itemShape = {
    ref: refSchema('resource', namespace),
    ...measuredItemShape,
  };
  const outline = z
    .array(pointSchema)
    .min(3, TOO_FEW_POINTS)
    .refine(points => points.length < 3 || getArea(points) > 0, ON_ONE_LINE);
  const checkItems = (items: { ref: string }[], ctx: z.RefinementCtx) =>
    checkUnique(
      items.map(({ ref }) => ref),
      ctx,
      'items',
      'ref',
    );
  const partShape = {
    outline: outline.optional(),
    items: z.array(z.strictObject(itemShape)).default([]),
  };

  return {
    building: z
      .strictObject({
        units: z.enum(['m', 'ft']).default('m'),
        floors: z
          .array(
            z.strictObject({
              id: text,
              height: length.optional(),
              elevation: z.number().optional(),
            }),
          )
          .default([]),
        items: z
          .array(z.strictObject({ ...itemShape, floor: text.optional() }))
          .default([]),
      })
      .superRefine(({ floors, items }, ctx) => {
        checkUnique(
          floors.map(({ id }) => id),
          ctx,
          'floors',
          'id',
        );
        floors.forEach(({ id }, i) => {
          if (!floorIds.includes(id)) {
            ctx.addIssue({
              code: 'custom',
              path: ['floors', i, 'id'],
              message: `Not one of the building's floors: ${id}`,
            });
          }
        });
        checkItems(items, ctx);
        checkFloors(floorIds, items, ctx, 'items');
      }),
    room: z
      .strictObject({
        ...partShape,
        openings: z.array(openingSchema).default([]),
        height: length.optional(),
      })
      .superRefine((layout, ctx) => {
        checkOpenings(layout, ctx);
        checkItems(layout.items, ctx);
      }),
    outdoor: z
      .strictObject(partShape)
      .superRefine(({ items }, ctx) => checkItems(items, ctx)),
  };
}

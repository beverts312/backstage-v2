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
const pairSchema = z
  .tuple([z.number(), z.number()], { error: 'Must be a pair, as [x, y]' })
  .transform(([x, y]): Point => ({ x, y }));

const rectangleSchema = z
  .strictObject({ x: z.number(), y: z.number(), width: length, depth: length })
  .transform(({ x, y, width, depth }): Point[] => [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + depth },
    { x, y: y + depth },
  ]);

const TOO_FEW_POINTS = 'Must have at least three points';
const ON_ONE_LINE = 'Must not all be on one line';

const polygonSchema = z
  .strictObject({ points: z.array(pairSchema).min(3, TOO_FEW_POINTS) })
  .transform(({ points }) => points)
  .refine(points => getArea(points) > 0, {
    path: ['points'],
    message: ON_ONE_LINE,
  });

/** Not a union, whose errors don't say what is wrong. */
const outlineSchema = z.unknown().transform((value, ctx): Point[] => {
  const isPolygon =
    typeof value === 'object' && value !== null && 'points' in value;
  const result = (isPolygon ? polygonSchema : rectangleSchema).safeParse(value);
  if (result.success) {
    return result.data;
  }
  for (const { path, message } of result.error.issues) {
    ctx.addIssue({ code: 'custom', path, message });
  }
  return z.NEVER;
});

const createOpeningSchema = (point: z.ZodType<Point>) =>
  z
    .strictObject({
      type: z.enum(['door', 'window']),
      from: point,
      to: point,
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
 * an error rather than ignored.
 *
 * @param namespace - The entity's own, for refs that don't have one.
 */
export function createPlaceSchemas(namespace: string) {
  const itemShape = {
    ref: refSchema('resource', namespace),
    ...measuredItemShape,
  };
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
      units: z.enum(['m', 'ft']).default('m'),
      floors: z
        .array(
          z.strictObject({
            id: text,
            title: text.optional(),
            height: length.optional(),
            elevation: z.number().optional(),
          }),
        )
        .default([]),
      contents: z
        .array(z.strictObject({ ...itemShape, floor: text.optional() }))
        .default([]),
    })
    .superRefine(({ floors, contents }, ctx) => {
      const floorIds = floors.map(({ id }) => id);
      checkUnique(floorIds, ctx, 'floors', 'id');
      checkUnique(
        contents.map(({ ref }) => ref),
        ctx,
        'contents',
        'ref',
      );
      checkFloors(floorIds, contents, ctx, 'contents');
    });

  /** Of what is part of a building. */
  const partShape = {
    ...commonShape,
    parent: refSchema('place', namespace).refine(
      ref => ref.startsWith('place:'),
      'Must be a Place',
    ),
    floor: text.optional(),
    outline: outlineSchema.optional(),
    contents: z.array(z.strictObject(itemShape)).default([]),
  };
  const checkPart = (
    {
      floor,
      outline,
      contents,
    }: { floor?: string; outline?: Point[]; contents: { ref: string }[] },
    ctx: z.RefinementCtx,
  ) => {
    if (outline && floor === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['floor'],
        message: 'Required for a place with an outline',
      });
    }
    checkUnique(
      contents.map(({ ref }) => ref),
      ctx,
      'contents',
      'ref',
    );
  };

  const room = z
    .strictObject({
      type: z.literal('room'),
      ...partShape,
      height: length.optional(),
      openings: z.array(createOpeningSchema(pairSchema)).default([]),
    })
    .superRefine((spec, ctx) => {
      checkOpenings(spec, ctx);
      checkPart(spec, ctx);
    });

  const outdoor = z
    .strictObject({ type: z.literal('outdoor'), ...partShape })
    .superRefine(checkPart);

  return { building, room, outdoor };
}

/**
 * The schema for the layout of each type of place, with the rules that its
 * measurements have in a `spec`.
 *
 * @param namespace - The place's own, for refs that don't have one.
 * @param floorIds - Those that a building has.
 */
export function createLayoutSchemas(namespace: string, floorIds: string[]) {
  const point = z.strictObject({ x: z.number(), y: z.number() });
  const itemShape = {
    ref: refSchema('resource', namespace),
    ...measuredItemShape,
  };
  const outline = z
    .array(point)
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
        openings: z.array(createOpeningSchema(point)).default([]),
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

import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import { getPlaceSpec } from './entity';
import { PlaceLayout } from './layout';
import { formatIssues } from './schemas';

const FORMAT = 'places-layout';

/** The layout of a place in a file, by its full ref. @public */
export interface LayoutInFile {
  placeRef: string;
  layout: PlaceLayout;
}

/**
 * The text of a file with the layouts of a building and of its rooms and outdoor
 * places, for {@link parseLayoutFile}. It leaves out floors that the building no
 * longer has, as those can't be saved.
 *
 * @public
 */
export function createLayoutFile(
  building: Entity,
  layouts: LayoutInFile[],
): string {
  const buildingRef = stringifyEntityRef(building);
  const spec = getPlaceSpec(building);
  const floorIds = new Set(
    spec?.success && spec.data.type === 'building'
      ? spec.data.floors.map(({ id }) => id)
      : [],
  );
  const places = layouts
    .map(({ placeRef, layout }) => ({
      ref: placeRef,
      layout:
        placeRef === buildingRef
          ? {
              ...layout,
              floors: layout.floors?.filter(({ id }) => floorIds.has(id)),
              items: layout.items?.filter(
                ({ floor }) => floor === undefined || floorIds.has(floor),
              ),
            }
          : layout,
    }))
    .sort((a, b) => a.ref.localeCompare(b.ref));
  const file = { format: FORMAT, version: 1, building: buildingRef, places };
  return `${JSON.stringify(file, undefined, 2)}\n`;
}

/** Each error names the field it is about. @public */
export type LayoutFileResult =
  | { success: true; data: LayoutInFile[] }
  | { success: false; errors: string[] };

/**
 * Reads a file of {@link createLayoutFile}. It doesn't validate the layouts,
 * which is up to `parsePlaceLayout` and done by the backend.
 *
 * @param buildingRef - The full ref of the building it has to be of.
 * @public
 */
export function parseLayoutFile(
  text: string,
  buildingRef: string,
): LayoutFileResult {
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    return { success: false, errors: ['Not a JSON file'] };
  }
  const result = z
    .object({
      format: z.literal(FORMAT),
      version: z.literal(1),
      building: z.literal(buildingRef),
      places: z
        .array(
          z.strictObject({
            ref: z.string(),
            layout: z.record(z.string(), z.unknown()),
          }),
        )
        .min(1),
    })
    .safeParse(content);
  return result.success
    ? {
        success: true,
        data: result.data.places.map(({ ref, layout }) => ({
          placeRef: ref,
          layout: layout as PlaceLayout,
        })),
      }
    : { success: false, errors: formatIssues('file', result.error) };
}

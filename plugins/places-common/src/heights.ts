import { Floor, Point } from './types';

/**
 * How high each floor is above the building's zero height, by its ID. The floors
 * have to be from bottom to top, as in a building.
 *
 * A floor that doesn't say is on top of the one below it, and the lowest is at 0.
 * It is left out if that can't be told, as the one below has no height.
 *
 * @public
 */
export function getFloorElevations(
  floors: Pick<Floor, 'id' | 'height' | 'elevation'>[],
): Map<string, number> {
  const elevations = new Map<string, number>();
  let top: number | undefined = 0;
  for (const { id, height, elevation: own } of floors) {
    const elevation: number | undefined = own ?? top;
    if (elevation !== undefined) {
      elevations.set(id, elevation);
    }
    top =
      elevation !== undefined && height !== undefined
        ? elevation + height
        : undefined;
  }
  return elevations;
}

/**
 * How high a room is: its own height, or else that of its floor. `undefined` if
 * neither says.
 *
 * @public
 */
export function getRoomHeight(
  room: { height?: number },
  floor?: { height?: number },
): number | undefined {
  return room.height ?? floor?.height;
}

/**
 * A way to show a floor: in 3D, as a plan, or as a layout that doesn't say where
 * rooms are.
 *
 * @public
 */
export type FloorView = '3d' | '2d' | 'layout';

/**
 * The views that there is data for, the best first. There is always at least one.
 *
 * To stack a floor on others, it also needs one of {@link getFloorElevations}.
 *
 * @param floor - Or a room by itself, with its {@link getRoomHeight}.
 * @param rooms - Those on the floor. One with an outline is enough.
 * @public
 */
export function getFloorViews(
  floor: { height?: number },
  rooms: { outline?: Point[] }[],
): FloorView[] {
  if (!rooms.some(({ outline }) => outline)) {
    return ['layout'];
  }
  return floor.height === undefined ? ['2d'] : ['3d', '2d'];
}

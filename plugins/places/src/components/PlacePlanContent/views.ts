import {
  BuildingSpec,
  RoomSpec,
  getFloorViews,
  getRoomHeight,
} from '@beverts312/backstage-plugin-places-common';
import { BuildingContents, FloorContents } from '../../api';
import { FloorPlanProps, FloorPlanRoom } from '../FloorPlan';
import { Floor3D, Model3D } from '../Plan3D/model';

/** One of the plans of a building. */
export interface BuildingView
  extends Pick<FloorPlanProps, 'items' | 'rooms' | 'building'> {
  id: string;
  title: string;
  /** If there are heights to show it in 3D. */
  model?: Model3D;
  /** Whether there is no 2D plan of it. */
  isOnly3d?: boolean;
  /** Names of what isn't in the 3D view, as it has no height or outline. */
  leftOut?: string[];
}

const canBe3d = (
  floor: FloorContents,
): floor is FloorContents & { height: number } =>
  getFloorViews(floor, floor.rooms).includes('3d');

/** The views of what is outdoors, and of all floors at once. */
function getOutdoorsView(
  { units, floors, outdoors }: BuildingContents,
  title: string,
): Omit<BuildingView, 'id'> {
  const measured = (outdoors?.places ?? []).filter(({ outline }) => outline);
  const level = floors
    .filter(canBe3d)
    .filter(({ id }) => measured.some(({ floor }) => floor === id));
  // One floor by itself can be at any height.
  const shown =
    level.length > 1
      ? level.filter(({ elevation }) => elevation !== undefined)
      : level;
  const elevations = new Map(
    shown.map(({ id, elevation = 0 }) => [id, elevation]),
  );
  const isShown = (floor?: string) => elevations.has(floor ?? '');
  return {
    title: 'Outdoors',
    rooms: outdoors?.places ?? [],
    building: { title, outlines: outdoors?.building ?? [] },
    model: shown.length
      ? {
          units,
          floors: shown.map(
            ({ id, height, rooms }): Floor3D => ({
              elevation: elevations.get(id)!,
              height,
              rooms,
              building: title,
            }),
          ),
          outdoors: measured
            .filter(({ floor }) => isShown(floor))
            .map(place => ({
              place,
              elevation: elevations.get(place.floor!)!,
            })),
        }
      : undefined,
    leftOut: measured
      .filter(({ floor }) => !isShown(floor))
      .map(place => place.title),
  };
}

function getStackedView(
  contents: BuildingContents,
): Omit<BuildingView, 'id'> | undefined {
  const { units, floors, elsewhere, outdoors } = contents;
  const stacked = floors.flatMap(floor =>
    canBe3d(floor) && floor.elevation !== undefined
      ? [{ ...floor, elevation: floor.elevation }]
      : [],
  );
  if (stacked.length < 2) {
    return undefined;
  }
  const places = outdoors?.places ?? [];
  const elevations = new Map(
    stacked.map(({ id, elevation }) => [id, elevation]),
  );
  const isShown = (floor?: string) => elevations.has(floor ?? '');
  return {
    title: 'All floors',
    rooms: [
      ...floors.flatMap(({ rooms }) => rooms),
      ...elsewhere.rooms,
      ...places,
    ],
    items: [...floors.flatMap(({ items }) => items), ...elsewhere.items],
    isOnly3d: true,
    model: {
      units,
      floors: stacked.map(({ elevation, height, rooms, items }) => ({
        elevation,
        height,
        rooms,
        items,
      })),
      outdoors: places
        .filter(({ outline, floor }) => outline && isShown(floor))
        .map(place => ({ place, elevation: elevations.get(place.floor!)! })),
    },
    leftOut: [
      ...floors.filter(({ id }) => !isShown(id)),
      ...places.filter(({ outline, floor }) => outline && !isShown(floor)),
    ].map(({ title }) => title),
  };
}

/**
 * Each floor with what is on none, and then what is outdoors and all floors at
 * once. Outdoors is apart, so that a large yard doesn't make the floors small.
 */
export function getViews(
  contents: BuildingContents,
  title: string,
): BuildingView[] {
  const { units, floors, elsewhere, outdoors } = contents;
  const views = floors.map(
    (floor): BuildingView => ({
      id: floor.id,
      title: floor.title,
      rooms: [...floor.rooms, ...elsewhere.rooms],
      items: [...floor.items, ...elsewhere.items],
      model: canBe3d(floor)
        ? {
            units,
            floors: [
              {
                elevation: 0,
                height: floor.height,
                rooms: floor.rooms,
                items: floor.items,
              },
            ],
          }
        : undefined,
    }),
  );
  // A floor can have the same ID, and had it first.
  const add = (id: string, view: Omit<BuildingView, 'id'>) => {
    const isTaken = views.some(other => other.id === id);
    if (isTaken) {
      add(`${id}-`, view);
    } else {
      views.push({ id, ...view });
    }
  };
  if (outdoors) {
    if (!views.length && (elsewhere.rooms.length || elsewhere.items.length)) {
      views.push({ id: 'indoors', title: 'Indoors', ...elsewhere });
    }
    add('outdoors', getOutdoorsView(contents, title));
  }
  const stacked = getStackedView(contents);
  if (stacked) {
    add('all', stacked);
  }
  return views;
}

/** A room by itself, if it or its floor has a height. */
export function getRoomModel(
  room: FloorPlanRoom,
  spec: RoomSpec,
  building: BuildingSpec | undefined,
): Model3D | undefined {
  const height = getRoomHeight(
    spec,
    building?.floors.find(({ id }) => id === spec.floor),
  );
  return building &&
    height !== undefined &&
    getFloorViews({ height }, [room]).includes('3d')
    ? {
        units: building.units,
        floors: [{ elevation: 0, height, rooms: [room] }],
      }
    : undefined;
}

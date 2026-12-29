import {
  Point,
  isPointInPolygon,
} from '@beverts312/backstage-plugin-places-common';
import { PixelSize } from '../FloorPlan/layout';
import { Orbit, Ray, eyeOf, project, rayThrough } from './camera';
import { Placed, Point3D, Surface } from './model';

/** How far along a line it goes through a surface, if it does. */
function reachOf({ origin, direction }: Ray, { z, outline }: Surface) {
  const reach = (z - origin.z) / direction.z;
  return reach > 0 &&
    Number.isFinite(reach) &&
    isPointInPolygon(
      {
        x: origin.x + reach * direction.x,
        y: origin.y + reach * direction.y,
      },
      outline,
    )
    ? reach
    : undefined;
}

/** Whether a floor is in front of a point, as that of a room above it is. */
export function isCovered(
  point: Point3D,
  orbit: Orbit,
  surfaces: Surface[],
): boolean {
  const origin = eyeOf(orbit);
  const direction = {
    x: point.x - origin.x,
    y: point.y - origin.y,
    z: point.z - origin.z,
  };
  return surfaces.some(surface => {
    const reach = reachOf({ origin, direction }, surface);
    // Not the floor that it is on.
    return reach !== undefined && reach < 1 - 1e-3;
  });
}

/** Where a marker is in the view: above its point, as a pin on a map. */
export function markerAt(
  position: Point3D,
  orbit: Orbit,
  size: PixelSize,
  diameter: number,
) {
  const { x, y, depth } = project(position, orbit, size);
  return { x, y: y - diameter / 2 - 2, depth };
}

export type Picked =
  | { type: 'item'; placed: Placed }
  | { type: 'room'; ref: string };

/** What is at a pixel. Items come before the rooms that they are in. */
export function pick(
  at: Point,
  orbit: Orbit,
  size: PixelSize,
  scene: { surfaces: Surface[]; placed: Placed[]; diameter: number },
): Picked | undefined {
  const { surfaces, placed, diameter } = scene;
  const [item] = placed
    .map(entry => ({
      entry,
      marker: markerAt(entry.position, orbit, size, diameter),
    }))
    .filter(
      ({ marker }) =>
        marker.depth > 0 &&
        Math.hypot(marker.x - at.x, marker.y - at.y) <= diameter / 2,
    )
    .sort((a, b) => a.marker.depth - b.marker.depth)
    .filter(({ entry }) => !isCovered(entry.position, orbit, surfaces));
  if (item) {
    return { type: 'item', placed: item.entry };
  }
  const ray = rayThrough(at, orbit, size);
  const [nearest] = surfaces
    .flatMap(surface => {
      const reach = reachOf(ray, surface);
      return reach === undefined ? [] : [{ surface, reach }];
    })
    .sort((a, b) => a.reach - b.reach);
  const room = nearest?.surface.room;
  return room && { type: 'room', ref: room.ref };
}

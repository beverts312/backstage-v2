import {
  PlanLayer,
  PlanLayerItem,
} from '@beverts312/backstage-plugin-places-react';

/**
 * The layers that are about something in a place. It gets all floors, so that a layer
 * stays on the way to another one.
 */
export function layersFor(
  layers: PlanLayer[],
  floors: { rooms: { items?: PlanLayerItem[] }[]; items?: PlanLayerItem[] }[],
): PlanLayer[] {
  const all = floors.flatMap(({ rooms, items = [] }) => [
    ...rooms.flatMap(room => room.items ?? []),
    ...items,
  ]);
  return layers.filter(({ filter }) => !filter || all.some(filter));
}

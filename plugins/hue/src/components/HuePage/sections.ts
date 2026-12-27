import {
  HueResourceList,
  HueResourceWithState,
} from '@beverts312/backstage-plugin-hue-common';
import { keyOf } from '../../useHueResources';

export interface HueSection {
  key: string;
  title: string;
  /** The room itself, to control all of it. */
  room?: HueResourceWithState;
  /** Lights, or for the last section zones. */
  items: HueResourceWithState[];
}

/**
 * What to show on the page: a section for each room with its lights, then the
 * lights in no room, then the zones. The filter is part of the name of a light,
 * room or zone; a room that matches is shown with all its lights.
 */
export function toSections(
  { bridges, items }: HueResourceList,
  filter = '',
): HueSection[] {
  const text = filter.trim().toLocaleLowerCase();
  const matches = ({ name }: { name: string }) =>
    name.toLocaleLowerCase().includes(text);
  const sorted = [...items].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  const ofType = (type: string) => sorted.filter(item => item.type === type);
  const lights = ofType('light');
  const inRooms = new Set<string>();

  const sections: HueSection[] = ofType('room').map(room => {
    const all = lights.filter(
      light =>
        light.bridge === room.bridge && room.lights?.includes(light.resourceId),
    );
    all.forEach(light => inRooms.add(keyOf(light)));
    const roomMatches = matches(room);
    return {
      key: keyOf(room),
      title: bridges.length > 1 ? `${room.name} (${room.bridge})` : room.name,
      // Its switch would also change lights that the filter hides.
      room: roomMatches && all.length ? room : undefined,
      items: roomMatches ? all : all.filter(matches),
    };
  });
  sections.push(
    {
      key: 'other',
      title: sections.length ? 'Not in a room' : 'Lights',
      items: lights.filter(l => !inRooms.has(keyOf(l)) && matches(l)),
    },
    {
      key: 'zones',
      title: 'Zones',
      items: ofType('zone').filter(z => z.lights?.length && matches(z)),
    },
  );
  return sections.filter(section => section.items.length);
}

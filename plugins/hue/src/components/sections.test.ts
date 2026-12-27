import {
  HueResourceList,
  HueResourceType,
  HueResourceWithState,
} from '@beverts312/backstage-plugin-hue-common';
import { toSections } from './sections';

const item = (
  type: HueResourceType,
  name: string,
  lights?: string[],
  bridge = 'home',
): HueResourceWithState => ({
  bridge,
  resourceId: name,
  type,
  name,
  ...(lights ? { lights } : {}),
});
const list = (
  items: HueResourceWithState[],
  bridges = ['home'],
): HueResourceList => ({
  bridges: bridges.map(name => ({ name, connection: 'connected' })),
  items,
});
const show = (resources: HueResourceList, filter?: string) =>
  toSections(resources, filter).map(({ title, room, items }) => [
    title,
    Boolean(room),
    items.map(({ name }) => name),
  ]);

const HOME = list([
  item('bridge', 'Bridge'),
  item('room', 'Office', ['Lamp 10', 'Lamp 2']),
  item('room', 'Attic', []),
  item('room', 'Bedroom', ['Reading']),
  item('light', 'Lamp 10'),
  item('light', 'Lamp 2'),
  item('light', 'Reading'),
  item('light', 'Garage'),
  item('accessory', 'Switch'),
  item('zone', 'Downstairs', ['Lamp 2', 'Garage']),
  item('zone', 'Empty', []),
]);

describe('toSections', () => {
  it('groups lights by room, then the rest, then zones', () => {
    expect(show(HOME)).toEqual([
      ['Bedroom', true, ['Reading']],
      ['Office', true, ['Lamp 2', 'Lamp 10']],
      ['Not in a room', false, ['Garage']],
      ['Zones', false, ['Downstairs']],
    ]);
  });

  it('filters by light, without the control for the whole room', () => {
    expect(show(HOME, ' lamp 2 ')).toEqual([['Office', false, ['Lamp 2']]]);
    expect(show(HOME, 'nothing')).toEqual([]);
  });

  it('shows all of a room or zone that matches', () => {
    expect(show(HOME, 'OFFICE')).toEqual([
      ['Office', true, ['Lamp 2', 'Lamp 10']],
    ]);
    expect(show(HOME, 'down')).toEqual([['Zones', false, ['Downstairs']]]);
  });

  it('says which bridge a room is on if there are more', () => {
    const items = ['home', 'work'].flatMap(bridge => [
      item('room', 'Office', ['Lamp'], bridge),
      item('light', 'Lamp', undefined, bridge),
    ]);
    expect(show(list(items, ['home', 'work']))).toEqual([
      ['Office (home)', true, ['Lamp']],
      ['Office (work)', true, ['Lamp']],
    ]);
  });

  it('has a plain title without rooms', () => {
    expect(show(list([item('light', 'Lamp')]))).toEqual([
      ['Lights', false, ['Lamp']],
    ]);
  });
});

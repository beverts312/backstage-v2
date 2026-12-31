import { Entity } from '@backstage/catalog-model';
import { toPlaces } from './usePlaces';

const place = (
  type: string,
  name: string,
  title: string,
  options: { building?: string; contents?: string[] } = {},
): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name, title },
  spec: { type },
  relations: [
    ...(options.building
      ? [{ type: 'partOf', targetRef: `place:default/${options.building}` }]
      : []),
    ...(options.contents ?? []).map(item => ({
      type: 'hasPart',
      targetRef: `resource:default/${item}`,
    })),
  ],
});

it('has the rooms and outdoor places of entities', () => {
  const { namesOf, refsOf, rooms } = toPlaces([
    place('building', 'house', 'House', { contents: ['meter'] }),
    place('building', 'cabin', 'Cabin'),
    place('room', 'office', 'Office', { building: 'house', contents: ['a'] }),
    place('room', 'cabin-hall', 'Hall', { building: 'cabin', contents: ['b'] }),
    place('room', 'hall', 'Hall', { building: 'house', contents: ['c', 'a'] }),
    place('outdoor', 'yard', 'Yard', { building: 'house', contents: ['d'] }),
  ]);
  expect([...namesOf]).toEqual([
    ['resource:default/a', ['Office', 'Hall (House)']],
    ['resource:default/b', ['Hall (Cabin)']],
    ['resource:default/c', ['Hall (House)']],
    ['resource:default/d', ['Yard']],
  ]);
  expect(refsOf.get('resource:default/meter')).toEqual(['place:default/house']);
  expect(refsOf.get('resource:default/a')).toEqual([
    'place:default/office',
    'place:default/hall',
  ]);
  expect(rooms.map(({ title }) => title)).toEqual([
    'Office',
    'Hall',
    'Hall',
    'Yard',
  ]);
});

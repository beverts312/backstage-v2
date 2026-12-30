import { Entity } from '@backstage/catalog-model';
import { toPlacesOf } from './usePlaces';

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
  const placesOf = toPlacesOf([
    place('building', 'house', 'House', { contents: ['meter'] }),
    place('building', 'cabin', 'Cabin'),
    place('room', 'office', 'Office', { building: 'house', contents: ['a'] }),
    place('room', 'cabin-hall', 'Hall', { building: 'cabin', contents: ['b'] }),
    place('room', 'hall', 'Hall', { building: 'house', contents: ['c', 'a'] }),
    place('outdoor', 'yard', 'Yard', { building: 'house', contents: ['d'] }),
  ]);
  expect([...placesOf]).toEqual([
    ['resource:default/a', ['Office', 'Hall (House)']],
    ['resource:default/b', ['Hall (Cabin)']],
    ['resource:default/c', ['Hall (House)']],
    ['resource:default/d', ['Yard']],
  ]);
});

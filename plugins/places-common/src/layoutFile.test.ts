import { Entity } from '@backstage/catalog-model';
import { createLayoutFile, parseLayoutFile } from './layoutFile';

const HOUSE = 'place:default/house';
const house: Entity = {
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'house' },
  spec: { type: 'building', owner: 'home', floors: [{ id: 'up' }] },
};
const office = { placeRef: 'place:default/office', layout: { height: 3 } };

it('has the same layouts after reading a file', () => {
  const layouts = [
    {
      placeRef: HOUSE,
      layout: {
        units: 'ft' as const,
        floors: [{ id: 'up', height: 8 }],
        items: [{ ref: 'resource:default/lamp', floor: 'up' }],
      },
    },
    office,
  ];
  const text = createLayoutFile(house, layouts);
  expect(parseLayoutFile(text, HOUSE)).toEqual({
    success: true,
    data: layouts,
  });
});

it('leaves out floors that are gone, which could not be saved', () => {
  const layout = {
    floors: [{ id: 'cellar', height: 8 }],
    items: [{ ref: 'resource:default/lamp', floor: 'cellar' }],
  };
  const text = createLayoutFile(house, [{ placeRef: HOUSE, layout }]);
  expect(parseLayoutFile(text, HOUSE)).toEqual({
    success: true,
    data: [{ placeRef: HOUSE, layout: { floors: [], items: [] } }],
  });
});

it.each([
  ['nonsense', 'Not a JSON file'],
  ['[]', 'file: '],
  [createLayoutFile(house, []), 'file.places: '],
  [
    createLayoutFile(house, [office]).replace('/house', '/cabin'),
    'file.building: ',
  ],
  [
    createLayoutFile(house, [office]).replace('"ref"', '"reef"'),
    'file.places.0',
  ],
])('refuses %j', (text, message) => {
  const result = parseLayoutFile(text, HOUSE);
  expect(result.success).toBe(false);
  expect(!result.success && result.errors[0]).toContain(message);
});

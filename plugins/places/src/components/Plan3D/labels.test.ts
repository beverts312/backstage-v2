import { PlanLayerData } from '@beverts312/backstage-plugin-places-react';
import { Orbit, fitOrbit } from './camera';
import { LabelInput, arrangeLabels, getWantedLabels } from './labels';
import {
  Model3D,
  getCorners,
  getLabels,
  getPlaced,
  getSurfaces,
} from './model';

const square = (x: number, side: number) => [
  { x, y: 0 },
  { x: x + side, y: 0 },
  { x: x + side, y: side },
  { x, y: side },
];
const room = (name: string, x: number, item?: string) => ({
  ref: name,
  title: name,
  outline: square(x, 10),
  items: item
    ? [{ ref: item, title: item, position: { x: 2, y: 8, z: 1 } }]
    : [],
});
const model: Model3D = {
  units: 'm',
  floors: [
    {
      elevation: 0,
      height: 3,
      rooms: [room('hall', 0, 'lamp'), room('office', 10, 'fan')],
    },
    { elevation: 3, height: 3, rooms: [room('attic', 0, 'heater')] },
  ],
};
const size = { width: 800, height: 500 };
const from = (tilt: number): Orbit =>
  fitOrbit(getCorners(model), { turn: 0, tilt }, size);
const wanted = (more: Partial<LabelInput> = {}) =>
  getWantedLabels({
    labels: getLabels(model),
    placed: getPlaced(model),
    surfaces: getSurfaces(model),
    counts: new Map(),
    highlighted: [],
    orbit: from(1.4),
    size,
    ...more,
  });
const textsOf = (labels: ReturnType<typeof wanted>) =>
  Object.fromEntries(labels.map(({ key, texts }) => [key, texts]));
const layer: PlanLayerData = {
  rooms: {
    hall: { value: '19 °C', description: '' },
    office: { value: '21 °C', description: '' },
    attic: { value: '30 °C', description: '' },
  },
  items: {
    lamp: { value: 'on', description: '' },
    fan: { value: 'off', description: '' },
  },
};

describe('getWantedLabels', () => {
  it('has the names of rooms, and not of one below another floor', () => {
    expect(textsOf(wanted())).toEqual({
      'room attic': ['attic'],
      'room office': ['office'],
    });
    // From low enough, there is a view into the floor below.
    expect(textsOf(wanted({ orbit: from(0.1) }))).toHaveProperty('room hall');
  });

  it('has values, and at least those if there is no space for names', () => {
    const counts = new Map([['attic', 4]]);
    expect(textsOf(wanted({ layer, counts }))).toEqual({
      'room attic': ['attic\n30 °C · 4 items', 'attic\n30 °C', '30 °C'],
      'room office': ['office\n21 °C', '21 °C'],
      // Not that of the lamp, which is below the attic.
      'item office fan': ['off'],
    });
  });

  it('starts with what is pointed out, then what has a value', () => {
    const first = (more: Partial<LabelInput>) => wanted(more)[0].key;
    const some = (rooms: PlanLayerData['rooms']) => ({ layer: { rooms } });
    expect(first({ highlighted: ['office'] })).toBe('room office');
    expect(first({ highlighted: ['attic'] })).toBe('room attic');
    for (const [one, other] of [
      ['office', 'attic'],
      ['attic', 'office'],
    ]) {
      const mark = { value: '1', description: '' };
      expect(first(some({ [one]: mark }))).toBe(`room ${one}`);
      expect(
        first(some({ [one]: mark, [other]: { ...mark, tone: 'neutral' } })),
      ).toBe(`room ${one}`);
      expect(
        first({
          ...some({ [one]: mark }),
          active: { type: 'room', ref: other },
        }),
      ).toBe(`room ${other}`);
    }
  });

  it('names the item in use, with its value and only once', () => {
    const placed = getPlaced(model).find(({ item }) => item.ref === 'fan')!;
    const labels = wanted({ layer, active: { type: 'item', placed } });
    expect(labels[0].texts).toEqual(['fan off']);
    expect(labels.map(({ key }) => key)).not.toContain('item office fan');
  });
});

describe('arrangeLabels', () => {
  const options = {
    size: { width: 200, height: 100 },
    markers: [{ x: 0, y: 0, width: 30, height: 100 }],
    widthOf: (text: string) =>
      Math.max(...text.split('\n').map(line => line.length * 10)),
  };
  const label = (key: string, x: number, ...texts: string[]) => ({
    key,
    texts,
    x,
    y: 50,
  });
  const arrange = (...labels: Parameters<typeof arrangeLabels>[0]) =>
    arrangeLabels(labels, options).map(({ key, text }) => [key, text]);

  it('shortens what would overlap, and then leaves it out', () => {
    expect(
      arrange(
        label('a', 100, 'office\n21'),
        label('b', 150, 'kitchen\n20', '20'),
        label('c', 110, 'hall\n19', '19'),
      ),
    ).toEqual([
      ['a', 'office\n21'],
      ['b', '20'],
    ]);
  });

  it('leaves out what is out of view, or in front of a marker', () => {
    expect(
      arrange(
        label('a', 300, 'far'),
        { ...label('b', 20, 'on'), avoidsMarkers: true },
        label('c', 20, 'room'),
      ),
    ).toEqual([['c', 'room']]);
  });
});

import { PlaceLayout } from '@beverts312/backstage-plugin-places-common';
import {
  EditorData,
  changeItem,
  dropIn,
  getChanges,
  getItems,
  moveTo,
  rebase,
} from './draft';

const HOUSE = 'place:default/house';
const OFFICE = 'place:default/office';
const square = [
  { x: 10, y: 10 },
  { x: 20, y: 10 },
  { x: 20, y: 20 },
  { x: 10, y: 20 },
];
const lamp = { ref: 'resource:default/lamp', title: 'Lamp' };
const desk = { ref: 'resource:default/desk', title: 'Desk' };
const meter = { ref: 'resource:default/meter', title: 'Meter' };

/** The titles are not in layouts, and the positions are in both. */
function dataOf(office: PlaceLayout, version = 3): EditorData {
  const measured = (item: typeof lamp) => ({
    ...item,
    ...office.items?.find(({ ref }) => ref === item.ref),
  });
  return {
    views: [
      {
        id: 'ground',
        title: 'Ground floor',
        floor: 'ground',
        rooms: [
          {
            ref: OFFICE,
            title: 'Office',
            outline: square,
            items: [measured(lamp), measured(desk)],
          },
        ],
      },
      { id: 'up', title: 'Upstairs', floor: 'up', rooms: [] },
    ],
    own: { ref: HOUSE, title: 'House', items: [meter] },
    layouts: [{ placeRef: OFFICE, version, layout: office }],
  };
}

const at = (item: { ref: string }, x: number, y = 1) => ({
  ref: item.ref,
  position: { x, y },
});
const inOffice = (item: typeof lamp) => ({ placeRef: OFFICE, item });

describe('changes', () => {
  const data = dataOf({ outline: square, items: [at(lamp, 1)] });

  it('are of whole layouts, with their versions', () => {
    const draft = changeItem(data, {}, inOffice(desk), {
      position: { x: 5, y: 5 },
    });
    expect(getChanges(data, draft)).toEqual([
      {
        placeRef: OFFICE,
        version: 3,
        layout: { outline: square, items: [at(lamp, 1), at(desk, 5, 5)] },
      },
    ]);
    expect(
      getItems(data, draft, data.views[0]).map(({ item }) => item),
    ).toMatchObject([
      { title: 'Lamp', position: { x: 1 } },
      { title: 'Desk', position: { x: 5 } },
      { title: 'Meter' },
    ]);
  });

  it('are none once they are taken back', () => {
    const off = changeItem(data, {}, inOffice(lamp), { position: undefined });
    expect(getChanges(data, off)[0].layout.items).toEqual([]);
    expect(getItems(data, off, data.views[0])[0].item.position).toBeUndefined();
    const back = changeItem(data, off, inOffice(lamp), {
      position: { y: 1, x: 1 },
    });
    expect(getChanges(data, back)).toEqual([]);
  });

  it('put things of the building on one floor, with a first version', () => {
    const own = { placeRef: HOUSE, item: meter };
    const [, up] = data.views;
    const draft = changeItem(
      data,
      {},
      own,
      moveTo(own, up, { x: 1.234, y: 2 }, 0)!,
    );
    expect(getChanges(data, draft)).toEqual([
      {
        placeRef: HOUSE,
        version: 0,
        layout: {
          items: [{ ref: meter.ref, position: { x: 1.23, y: 2 }, floor: 'up' }],
        },
      },
    ]);
    expect(getItems(data, {}, up)).toHaveLength(1);
    expect(getItems(data, draft, up)).toHaveLength(1);
    expect(getItems(data, draft, data.views[0])).toHaveLength(2);
  });
});

describe('rebase', () => {
  const before = dataOf({
    outline: square,
    items: [at(lamp, 1), at(desk, 1)],
  });

  it('keeps what others changed, but for what was changed here', () => {
    const wider = square.map(({ x, y }) => ({ x: x * 2, y }));
    const latest = dataOf(
      { outline: wider, height: 3, items: [at(lamp, 7), at(desk, 7)] },
      4,
    );
    const draft = changeItem(before, {}, inOffice(lamp), {
      position: { x: 2, y: 1 },
    });
    const merged = rebase(before, latest, draft);
    expect(getChanges(latest, merged)).toEqual([
      {
        placeRef: OFFICE,
        version: 4,
        layout: {
          outline: wider,
          height: 3,
          items: [at(lamp, 2), at(desk, 7)],
        },
      },
    ]);
  });

  it('keeps what was taken off the plan here or by others', () => {
    const latest = dataOf({ outline: square, items: [at(lamp, 7)] }, 4);
    const draft = changeItem(before, {}, inOffice(lamp), {
      position: undefined,
    });
    expect(rebase(before, latest, draft)[OFFICE].items).toEqual([]);
  });

  it('drops changes of a place that is gone', () => {
    const latest = { ...before, views: [], layouts: [] };
    const draft = changeItem(before, {}, inOffice(lamp), { rotation: 5 });
    expect(rebase(before, latest, draft)).toEqual({});
  });
});

describe('dropping', () => {
  it('is in the outline, or on a wall that is near', () => {
    expect(dropIn(square, { x: 12, y: 13 }, 0)).toEqual({ x: 12, y: 13 });
    expect(dropIn(square, { x: 21, y: 13 }, 1)).toEqual({ x: 20, y: 13 });
    expect(dropIn(square, { x: 21.5, y: 21.5 }, 1)).toBeUndefined();
  });

  it('is from the corner of the room, and keeps the height', () => {
    const [room] = dataOf({}).views[0].rooms;
    const item = { ...lamp, position: { x: 0, y: 0, z: 4 } };
    expect(moveTo({ item, room }, {}, { x: 12, y: 13 }, 0)).toEqual({
      position: { x: 2, y: 3, z: 4 },
    });
    expect(moveTo({ item, room }, {}, { x: 2, y: 3 }, 0)).toBeUndefined();
    const unmeasured = { ...room, outline: undefined };
    expect(
      moveTo({ item, room: unmeasured }, {}, { x: 12, y: 13 }, 9),
    ).toBeUndefined();
  });
});

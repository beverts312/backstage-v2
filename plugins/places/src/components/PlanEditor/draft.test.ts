import { PlaceLayout } from '@beverts312/backstage-plugin-places-common';
import {
  EditorData,
  changeItem,
  dropIn,
  getChanges,
  getItems,
  getProblems,
  getWarnings,
  measureView,
  movePlace,
  moveTo,
  rebase,
  removeOutline,
  reshapePlace,
} from './draft';
import { moveSide, rectangleOf } from './outlines';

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
    const wider = square.map(({ x, y }) => ({ x: x * 2 - 10, y }));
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

describe('rooms', () => {
  const door = {
    type: 'door' as const,
    from: { x: 10, y: 12 },
    to: { x: 10, y: 15 },
  };
  const data = dataOf({
    outline: square,
    openings: [door],
    items: [at(lamp, 1), { ref: desk.ref, size: { width: 1, depth: 1 } }],
  });
  const pullLeft = moveSide(square, 3, { x: -4, y: 0 });

  it('keep things on the floor when reshaped, and take them along when moved', () => {
    const wider = reshapePlace(data, {}, OFFICE, pullLeft)[OFFICE];
    expect(wider).toMatchObject({
      items: [at(lamp, 5), { ref: desk.ref }],
      openings: [{ from: { x: 6, y: 12 }, to: { x: 6, y: 15 } }],
    });
    const moved = movePlace(data, {}, OFFICE, { x: 1, y: 2 })[OFFICE];
    expect(moved).toMatchObject({
      outline: rectangleOf({ x: 11, y: 12 }, { x: 21, y: 22 }),
      items: [at(lamp, 1), { ref: desk.ref }],
      openings: [{ from: { x: 11, y: 14 }, to: { x: 11, y: 17 } }],
    });
  });

  it('go off the plan with their doors, and can be drawn again', () => {
    const off = removeOutline(data, {}, OFFICE);
    expect(off[OFFICE]).not.toHaveProperty('outline');
    expect(off[OFFICE]).not.toHaveProperty('openings');
    const view = { ...data.views[0], drawable: [OFFICE] };
    expect(measureView(view, off).rooms[0].outline).toBeUndefined();
    const again = reshapePlace(data, off, OFFICE, { outline: square });
    expect(measureView(view, again).rooms[0].outline).toEqual(square);
    expect(again[OFFICE].items?.[0]).toEqual(at(lamp, 1));
  });

  it("aren't drawn if they are on no floor", () => {
    const [view] = data.views;
    const undrawn = { ...view.rooms[0], outline: undefined };
    const draft = changeItem(data, {}, inOffice(lamp), { rotation: 5 });
    expect(
      measureView({ ...view, rooms: [undrawn], drawable: [] }, draft).rooms[0]
        .outline,
    ).toBeUndefined();
  });

  it("can't be saved with an outline that isn't valid", () => {
    const draft = reshapePlace(data, {}, OFFICE, { outline: square.slice(2) });
    expect(getProblems(data, getChanges(data, draft))).toEqual([
      { title: 'Office', problem: 'It needs at least three corners.' },
    ]);
    // One that was saved like that can still be changed otherwise.
    const old = dataOf({ outline: square.slice(2) });
    const turned = changeItem(old, {}, inOffice(lamp), { rotation: 5 });
    expect(getProblems(old, getChanges(old, turned))).toEqual([]);
  });

  it('warn about what overlaps or is outside', () => {
    const smaller = reshapePlace(
      data,
      {},
      OFFICE,
      moveSide(square, 3, { x: 4, y: 0 }),
    );
    const view = measureView(data.views[0], smaller);
    const other = { ref: 'place:default/hall', title: 'Hall', outline: square };
    const items = getItems(data, smaller, view);
    expect(getWarnings({ rooms: [...view.rooms, other] }, items)).toEqual({
      overlaps: [['Office', 'Hall']],
      outside: [expect.objectContaining({ placeTitle: 'Office' })],
    });
    const yard = { ...other, isOutdoor: true };
    expect(getWarnings({ rooms: [...view.rooms, yard] }, []).overlaps).toEqual(
      [],
    );
  });

  it('go on top of what others did, with things where they are on the floor', () => {
    const draft = reshapePlace(data, {}, OFFICE, pullLeft);
    const latest = dataOf(
      {
        outline: square,
        openings: [door, { ...door, type: 'window' }],
        items: [at(lamp, 3), at(desk, 2)],
      },
      4,
    );
    expect(rebase(data, latest, draft)[OFFICE]).toMatchObject({
      outline: pullLeft.outline,
      items: [at(lamp, 7), at(desk, 6)],
      openings: [
        { type: 'door', from: { x: 6 }, to: { x: 6 } },
        { type: 'window', from: { x: 6 }, to: { x: 6 } },
      ],
    });
    // And the other way round.
    const mine = changeItem(data, {}, inOffice(lamp), {
      position: { x: 2, y: 1 },
    });
    const reshaped = dataOf(draft[OFFICE], 4);
    expect(rebase(data, reshaped, mine)[OFFICE]).toMatchObject({
      outline: pullLeft.outline,
      items: [at(lamp, 6), { ref: desk.ref }],
    });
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

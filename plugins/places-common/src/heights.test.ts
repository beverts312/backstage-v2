import { getFloorElevations, getFloorViews, getRoomHeight } from './heights';

describe('getFloorElevations', () => {
  const elevationsOf = (...floors: { height?: number; elevation?: number }[]) =>
    Object.fromEntries(
      getFloorElevations(floors.map((floor, i) => ({ id: `${i}`, ...floor }))),
    );

  it('puts each floor on top of the one below it, from 0', () => {
    expect(elevationsOf({ height: 9 }, { height: 8 }, { height: 7 })).toEqual({
      0: 0,
      1: 9,
      2: 17,
    });
    expect(elevationsOf()).toEqual({});
  });

  it("uses a floor's own, and goes on from there", () => {
    expect(
      elevationsOf({ height: 9 }, { height: 8, elevation: 10 }, {}),
    ).toEqual({ 0: 0, 1: 10, 2: 18 });
  });

  it('has a basement below 0', () => {
    expect(
      elevationsOf({ height: 7, elevation: -8 }, { elevation: 0 }),
    ).toEqual({ 0: -8, 1: 0 });
    expect(elevationsOf({ height: 7, elevation: -8 }, {})).toEqual({
      0: -8,
      1: -1,
    });
  });

  it('leaves out what is above a floor without a height, until one says', () => {
    expect(
      elevationsOf({}, { height: 8 }, { height: 8 }, { elevation: 20 }),
    ).toEqual({ 0: 0, 3: 20 });
  });

  it('allows floors to overlap, as split levels do', () => {
    expect(
      elevationsOf({ height: 9 }, { height: 9, elevation: 4 }, {}),
    ).toEqual({ 0: 0, 1: 4, 2: 13 });
  });
});

describe('getRoomHeight', () => {
  it("is the room's own, also if higher than its floor, or the floor's", () => {
    expect(getRoomHeight({ height: 12 }, { height: 9 })).toBe(12);
    expect(getRoomHeight({}, { height: 9 })).toBe(9);
    expect(getRoomHeight({ height: 12 })).toBe(12);
    expect(getRoomHeight({}, {})).toBeUndefined();
  });
});

describe('getFloorViews', () => {
  const outline = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ];

  it('needs an outline for 2D, and a height too for 3D', () => {
    const rooms = [{}, { outline }];
    expect(getFloorViews({ height: 9 }, rooms)).toEqual(['3d', '2d']);
    expect(getFloorViews({}, rooms)).toEqual(['2d']);
    expect(getFloorViews({ height: 9 }, [{}])).toEqual(['layout']);
    expect(getFloorViews({}, [])).toEqual(['layout']);
  });
});

import { Point } from '@beverts312/backstage-plugin-places-common';
import {
  MARGIN,
  MARKER,
  clampView,
  doorPath,
  fillHeightFor,
  fitText,
  fullScreenHeightFor,
  heightFor,
  placeLabel,
  scaleOf,
  spreadMarkers,
  textWidth,
  zoomAt,
} from './layout';

const polygon = (...pairs: [number, number][]): Point[] =>
  pairs.map(([x, y]) => ({ x, y }));

const bounds = { x: 10, y: 20, width: 40, depth: 20 };
const size = { width: 864, height: 464 };
const whole = { zoom: 1, center: { x: 30, y: 30 } };

describe('fitting', () => {
  it('fills the width or height, less the margin', () => {
    expect(scaleOf(bounds, size, 1)).toBe(20);
    expect(scaleOf(bounds, { width: 864, height: 264 }, 1)).toBe(10);
    expect(scaleOf(bounds, size, 3)).toBe(60);
  });

  it('copes with a single point and very little space', () => {
    const point = { x: 1, y: 1, width: 0, depth: 0 };
    expect(scaleOf(point, size, 1)).toBeGreaterThan(0);
    expect(scaleOf(bounds, { width: 10, height: 10 }, 1)).toBeGreaterThan(0);
    expect(heightFor(point, 400)).toBeGreaterThan(0);
  });

  it('has a height that suits the shape, within limits', () => {
    expect(heightFor(bounds, 864)).toBe(400 + 2 * MARGIN);
    expect(heightFor({ ...bounds, depth: 1 }, 864)).toBe(200);
    expect(heightFor({ ...bounds, depth: 400 }, 864)).toBe(560);
  });

  it('can fill the window, within limits', () => {
    expect(fillHeightFor(900, 1080)).toBe(800);
    expect(fillHeightFor(900, 500)).toBe(400);
    expect(fillHeightFor(320, 1080)).toBe(400);
    expect(fillHeightFor(320, 1400)).toBe(400);
  });

  it('fills the screen whatever the width, but is never tiny', () => {
    expect(fullScreenHeightFor(1080)).toBe(840);
    expect(fullScreenHeightFor(500)).toBe(400);
  });
});

describe('zooming and panning', () => {
  it('stays centered when everything fits', () => {
    expect(
      clampView({ zoom: 0.2, center: { x: 0, y: 0 } }, bounds, size),
    ).toEqual(whole);
  });

  it('keeps the plan in sight', () => {
    const { center } = clampView(
      { zoom: 2, center: { x: 1000, y: -1000 } },
      bounds,
      size,
    );
    // The right edge of the plan is a margin away from the right of the view.
    expect((50 - center.x) * 40).toBeCloseTo(size.width / 2 - MARGIN);
    expect((center.y - 20) * 40).toBeCloseTo(size.height / 2 - MARGIN);
  });

  it('keeps what is under the pointer there', () => {
    const anchor = { x: 632, y: 308 };
    const under = (view: typeof whole) => {
      const scale = scaleOf(bounds, size, view.zoom);
      return {
        x: view.center.x + (anchor.x - size.width / 2) / scale,
        y: view.center.y + (anchor.y - size.height / 2) / scale,
      };
    };
    const zoomed = zoomAt(whole, 2, anchor, bounds, size);
    expect(zoomed.zoom).toBe(2);
    expect(under(zoomed).x).toBeCloseTo(under(whole).x);
    expect(under(zoomed).y).toBeCloseTo(under(whole).y);
  });
});

describe('spreadMarkers', () => {
  it('leaves markers alone that do not overlap', () => {
    const points = polygon([0, 0], [100, 0], [0, 50]);
    expect(spreadMarkers(points)).toEqual(points);
  });

  it('separates any number of items in the same place', () => {
    const markers = spreadMarkers(
      Array.from({ length: 200 }, (_, i) => ({ x: i % 3, y: 0 })),
    );
    let nearest = Infinity;
    markers.forEach((a, i) =>
      markers.slice(i + 1).forEach(b => {
        nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y));
      }),
    );
    expect(nearest).toBeGreaterThan(MARKER);
    expect(markers[0]).toEqual({ x: 0, y: 0 });
  });
});

describe('spreadMarkers within a box', () => {
  const crowd = Array.from({ length: 40 }, () => ({ x: 5, y: 5 }));
  const isIn = ({ x, y }: Point, edge: number) =>
    x >= 0 && y >= 0 && x <= edge && y <= edge;

  it('stays inside while there is room', () => {
    const within = { x: 0, y: 0, width: 300, height: 300 };
    const markers = spreadMarkers(crowd, within);
    expect(markers.every(marker => isIn(marker, 300))).toBe(true);
  });

  it('goes outside when it is full', () => {
    const within = { x: 0, y: 0, width: 60, height: 60 };
    const markers = spreadMarkers(crowd, within);
    expect(markers).toHaveLength(40);
    expect(markers.every(marker => isIn(marker, 60))).toBe(false);
  });
});

describe('placeLabel', () => {
  it('goes in the top left of a rectangle', () => {
    const room = polygon([10, 10], [210, 10], [210, 110], [10, 110]);
    expect(placeLabel(room, 80)).toMatchObject({ x: 16, y: 16, width: 80 });
  });

  it('goes further down if the top is too narrow', () => {
    const room = polygon(
      [0, 0],
      [40, 0],
      [40, 50],
      [200, 50],
      [200, 100],
      [0, 100],
    );
    const box = placeLabel(room, 100)!;
    expect(box.y).toBeGreaterThanOrEqual(50);
    expect(box.width).toBe(100);
  });

  it('is narrower than asked for if nothing is wide enough', () => {
    const room = polygon([0, 0], [50, 0], [50, 50], [0, 50]);
    expect(placeLabel(room, 100)!.width).toBe(38);
  });

  it('is left out of a sliver', () => {
    expect(placeLabel(polygon([0, 0], [90, 0], [90, 9], [0, 9]), 50)).toBe(
      undefined,
    );
  });
});

describe('fitText', () => {
  it('shortens what is too long, or leaves it out', () => {
    expect(fitText('Living room', textWidth('Living room'))).toBe(
      'Living room',
    );
    expect(fitText('Living room', textWidth('12345678'))).toBe('Living…');
    expect(fitText('Living room', 10)).toBe('');
  });
});

describe('doorPath', () => {
  const room = polygon([0, 0], [100, 0], [100, 100], [0, 100]);

  it.each([
    ['top', [40, 0], [60, 0], 'M 40 0 L 40 20 A 20 20 0 0 0 60 0'],
    [
      'top, hung on the right',
      [60, 0],
      [40, 0],
      'M 60 0 L 60 20 A 20 20 0 0 1 40 0',
    ],
    ['left', [0, 40], [0, 60], 'M 0 40 L 20 40 A 20 20 0 0 1 0 60'],
  ] as [string, [number, number], [number, number], string][])(
    'opens into the room from the %s',
    (_, from, to, path) => {
      const [a, b] = polygon(from, to);
      expect(doorPath(a, b, room).replace(/-0/g, '0')).toBe(path);
    },
  );
});

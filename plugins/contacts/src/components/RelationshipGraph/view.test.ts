import {
  MAX_SCALE,
  clampView,
  fitView,
  followBox,
  revealBox,
  startView,
  zoomAt,
} from './view';

const size = { width: 1000, height: 500 };
const large = { width: 4000, height: 1000 };

describe('view', () => {
  it('fits a large diagram, and centers a small one at its own size', () => {
    const view = fitView(large, size);
    expect(view.scale).toBeCloseTo(968 / 4000);
    expect(view.x).toBeCloseTo(16);
    expect(fitView({ width: 200, height: 100 }, size)).toEqual({
      scale: 1,
      x: 400,
      y: 200,
    });
  });

  it('starts in the middle, at a size to read', () => {
    const view = startView(large, size);
    expect(view.scale).toBe(0.85);
    expect(view.x + view.scale * 2000).toBeCloseTo(500);
    expect(view.y + view.scale * 500).toBeCloseTo(250);
    const small = { width: 200, height: 100 };
    expect(startView(small, size)).toEqual(fitView(small, size));
  });

  it('keeps the point under the pointer in place while zooming', () => {
    const before = { scale: 1, x: -1000, y: -200 };
    const anchor = { x: 300, y: 100 };
    const after = zoomAt(before, 1.5, anchor, large, size);
    expect(after.scale).toBe(1.5);
    expect((anchor.x - after.x) / after.scale).toBeCloseTo(1300);
    expect((anchor.y - after.y) / after.scale).toBeCloseTo(300);
  });

  it('limits the zoom, and how far to pan', () => {
    expect(clampView({ scale: 9, x: 0, y: 0 }, large, size).scale).toBe(
      MAX_SCALE,
    );
    expect(clampView({ scale: 0.01, x: 0, y: 0 }, large, size)).toEqual(
      fitView(large, size),
    );
    expect(clampView({ scale: 1, x: 900, y: -9000 }, large, size)).toEqual({
      scale: 1,
      x: 16,
      y: 500 - 1000 - 16,
    });
  });

  it('pans to a box only if it is out of view', () => {
    const view = { scale: 1, x: 0, y: 0 };
    const box = { x: 100, y: 100, width: 220, height: 68 };
    expect(revealBox(view, box, large, size)).toEqual(view);
    expect(revealBox(view, { ...box, x: 2000 }, large, size)).toEqual({
      scale: 1,
      x: 1000 - 16 - 2220,
      y: 0,
    });
  });

  it('follows a box that moved, and pans to those that were added', () => {
    const view = { scale: 1, x: -500, y: -100 };
    const before = { x: 900, y: 300, width: 200, height: 40 };
    const after = { ...before, x: 1200 };
    const follow = (...added: number[]) =>
      followBox(
        view,
        before,
        after,
        added.map(x => ({ ...before, x })),
        large,
        size,
      ).x;
    // It stays at 400 on the screen.
    expect(follow()).toBe(-800);
    expect(follow(900)).toBe(-800);
    expect(follow(600)).toBe(16 - 600);
    // These don't both fit, so it is at least in view itself.
    expect(follow(0, 3000) + after.x).toBeGreaterThanOrEqual(16);
    expect(follow(0, 3000) + after.x + 200).toBeLessThanOrEqual(1000 - 16);
  });
});

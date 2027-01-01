import { RelationshipType } from '@beverts312/backstage-plugin-contacts-common';
import { RelationshipGraph } from './relationshipGraph';
import { layoutRelationships } from './relationshipLayout';

type Edge = [from: string, to: string, ...types: RelationshipType[]];

const graphOf = (edges: Edge[]): RelationshipGraph => ({
  nodes: [...new Set(['me', ...edges.flatMap(([a, b]) => [a, b])])].map(id => ({
    id,
    name: id,
    isSelf: id === 'me',
    isInCatalog: true,
    isExpanded: true,
    hiddenCount: 0,
  })),
  edges: edges.map(([from, to, ...types]) => ({
    from,
    to,
    types,
    label: types.join(', '),
  })),
});

/** The middle of each, relative to the user. Checks what is always so. */
const layout = (...edges: Edge[]) => {
  const result = layoutRelationships(graphOf(edges));
  const middles = new Map(
    [...result.boxes].map(([id, box]) => [
      id,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    ]),
  );
  const me = middles.get('me')!;
  expect(me.x).toBeCloseTo(result.width / 2);
  expect(me.y).toBeCloseTo(result.height / 2);

  const boxes = [...result.boxes.values()];
  boxes.forEach((a, index) => {
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(result.width);
    expect(a.y + a.height).toBeLessThanOrEqual(result.height);
    for (const b of boxes.slice(index + 1)) {
      expect(
        Math.abs(a.x - b.x) >= a.width || Math.abs(a.y - b.y) >= a.height,
      ).toBe(true);
    }
  });
  expect(result.edges).toHaveLength(edges.length);
  for (const { path, label } of result.edges) {
    expect(path).not.toMatch(/NaN|undefined/);
    expect(Number.isFinite(label.x + label.y)).toBe(true);
  }
  return (id: string) => ({
    x: Math.round(middles.get(id)!.x - me.x),
    y: Math.round(middles.get(id)!.y - me.y),
  });
};

describe('layoutRelationships', () => {
  it('puts a user without relationships in the middle', () => {
    expect(layout()('me')).toEqual({ x: 0, y: 0 });
  });

  it.each<[RelationshipType, number, number]>([
    ['parent', 0, -1],
    ['child', 0, 1],
    ['spouse', 1, 0],
    ['sibling', -1, 0],
    ['cousin', -1, 0],
    ['friend', -1, 0],
    ['colleague', 1, 0],
    ['service-provider', 1, 0],
    ['client', 1, 0],
    ['other', -1, 0],
  ])('has a %s in their place', (type, x, y) => {
    const at = layout(['me', 'them', type])('them');
    expect([Math.sign(at.x), Math.sign(at.y)]).toEqual([x, y]);
  });

  it('has a row for each generation', () => {
    const at = layout(
      ['me', 'mother', 'parent'],
      ['me', 'father', 'parent'],
      ['me', 'wife', 'spouse'],
      ['me', 'brother', 'sibling'],
      ['me', 'daughter', 'child'],
      ['mother', 'father', 'spouse'],
      ['mother', 'brother', 'child'],
      ['mother', 'grandmother', 'parent'],
      ['wife', 'daughter', 'child'],
      ['daughter', 'grandson', 'child'],
    );
    const row = at('daughter').y;
    expect(row).toBeGreaterThan(0);
    expect(at('grandson').y).toBe(2 * row);
    expect(at('mother').y).toBe(-row);
    expect(at('father').y).toBe(-row);
    expect(at('grandmother').y).toBe(-2 * row);
    expect(at('wife').y).toBe(0);
    expect(at('brother').y).toBe(0);
    // Nobody is between a couple.
    expect(Math.abs(at('mother').x - at('father').x)).toBe(at('wife').x);
    expect(at('brother').x).toBeLessThan(0);
  });

  it('has siblings nearer than cousins', () => {
    const at = layout(
      ['me', 'cousin1', 'cousin'],
      ['me', 'cousin2', 'cousin'],
      ['me', 'brother', 'sibling'],
      ['me', 'sister', 'sibling'],
    );
    const far = (id: string) => Math.abs(at(id).x);
    const nearest = Math.min(far('cousin1'), far('cousin2'));
    expect(far('brother')).toBeLessThan(nearest);
    expect(far('sister')).toBeLessThan(nearest);
  });

  it('goes by family first, then friend, and then colleague', () => {
    const at = layout(
      ['me', 'mother', 'parent', 'colleague'],
      ['me', 'pal', 'friend', 'colleague'],
      ['me', 'boss', 'colleague', 'other'],
    );
    expect(at('mother')).toEqual({ x: 0, y: expect.any(Number) });
    expect(at('mother').y).toBeLessThan(0);
    expect(at('pal').x).toBeLessThan(0);
    expect(at('boss').x).toBeGreaterThan(0);
  });

  it('keeps whom others know on their side, and further out', () => {
    const at = layout(
      ['me', 'pal', 'friend'],
      ['me', 'boss', 'colleague'],
      ['me', 'mother', 'parent'],
      ['pal', 'pal-mother', 'parent'],
      ['pal', 'pal-boss', 'colleague'],
      ['boss', 'boss-pal', 'friend'],
      ['mother', 'mother-pal', 'friend'],
      ['mother', 'mother-boss', 'colleague'],
    );
    expect(at('pal-mother').x).toBe(at('pal').x);
    expect(at('pal-mother').y).toBeLessThan(at('pal').y);
    expect(at('pal-boss').x).toBeLessThan(at('pal').x);
    expect(at('boss-pal').x).toBeGreaterThan(at('boss').x);
    expect(at('mother-pal').x).toBeLessThan(0);
    expect(at('mother-pal').y).toBeLessThan(0);
    expect(at('mother-boss').x).toBeGreaterThan(0);
    expect(at('mother-boss').y).toBeLessThan(0);
  });

  it('copes with contradictions and with links across', () => {
    const at = layout(
      ['me', 'a', 'parent'],
      ['me', 'b', 'child'],
      ['a', 'b', 'parent', 'spouse'],
      ['me', 'pal', 'friend'],
      ['me', 'pal2', 'friend'],
      ['me', 'boss', 'colleague'],
      ['pal', 'pal2', 'friend'],
      ['pal', 'boss', 'friend'],
      ['b', 'boss', 'other'],
    );
    expect(at('a').y).toBeLessThan(0);
    expect(at('b').y).toBeGreaterThan(0);
  });

  it('splits a long column', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `pal${i}`);
    const at = layout(...ids.map((id): Edge => ['me', id, 'friend']));
    const columns = new Set(ids.map(id => at(id).x));
    expect(columns.size).toBeGreaterThan(1);
    expect(Math.max(...columns)).toBeLessThan(0);
    const ys = ids.map(id => at(id).y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(600);
  });

  it('keeps lines between columns off the people', () => {
    const edges: Edge[] = [
      ['me', 'brother', 'sibling'],
      ['me', 'wife', 'spouse'],
      ['me', 'sister', 'sibling'],
      ...Array.from({ length: 25 }, (_, i): Edge => ['me', `p${i}`, 'friend']),
      ...Array.from(
        { length: 25 },
        (_, i): Edge => ['me', `c${i}`, 'colleague'],
      ),
      ['p0', 'c0', 'friend'],
      ['p1', 'p4', 'friend'],
    ];
    const result = layoutRelationships(graphOf(edges));
    const boxes = [...result.boxes.values()];
    result.edges.slice(3).forEach(({ path }) => {
      const numbers = path.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number);
      for (let i = 2; i < numbers.length; i += 2) {
        const [x1, y1, x2, y2] = numbers.slice(i - 2, i + 2);
        const isInside = boxes.some(
          ({ x, y, width, height }) =>
            Math.max(x1, x2) > x + 1 &&
            Math.min(x1, x2) < x + width - 1 &&
            Math.max(y1, y2) > y + 1 &&
            Math.min(y1, y2) < y + height - 1,
        );
        expect(isInside).toBe(false);
      }
    });
  });
});

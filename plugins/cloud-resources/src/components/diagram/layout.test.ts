import { Box, LayoutInput, layoutDiagram } from './layout';

const contains = (outer: Box, inner: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const input: LayoutInput = {
  items: [
    { id: 'cdn' },
    {
      id: 'net',
      items: [
        { id: 'public', items: [{ id: 'lb' }] },
        { id: 'private', items: [{ id: 'vm' }, { id: 'db' }] },
        { id: 'empty', items: [] },
      ],
    },
    { id: 'peer', items: [{ id: 'other' }] },
  ],
  edges: [
    ['cdn', 'lb'],
    ['lb', 'vm'],
    // Between groups.
    ['net', 'peer'],
    // Within a group, and to nowhere.
    ['vm', 'net'],
    ['vm', 'gone'],
  ],
};

describe('layoutDiagram', () => {
  it('puts labels on their lines, clear of boxes and each other', async () => {
    const { boxes, labels, routes } = await layoutDiagram({
      items: [
        { id: 'apps', items: [{ id: 'app' }] },
        { id: 'data', items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
        { id: 'security', items: [{ id: 'role' }] },
      ],
      edges: [
        ['role', 'a', 'read'],
        ['role', 'b', 'write'],
        ['app', 'role'],
        ['role', 'c', 'admin'],
      ],
    });
    expect(labels.map(Boolean)).toEqual([true, true, false, true]);
    labels.forEach((label, index) => {
      if (!label) {
        return;
      }
      const middle = {
        x: label.x + label.width / 2,
        y: label.y + label.height / 2,
      };
      const route = routes[index]!;
      const isOnLine = route.slice(1).some((to, i) => {
        const from = route[i];
        return (
          middle.x >= Math.min(from.x, to.x) - 1 &&
          middle.x <= Math.max(from.x, to.x) + 1 &&
          middle.y >= Math.min(from.y, to.y) - 1 &&
          middle.y <= Math.max(from.y, to.y) + 1
        );
      });
      expect(isOnLine).toBe(true);
      for (const id of ['app', 'role', 'a', 'b', 'c']) {
        expect(overlaps(label, boxes.get(id)!)).toBe(false);
      }
      labels.slice(index + 1).forEach(other => {
        expect(other && overlaps(label, other)).toBeFalsy();
      });
    });
  });

  it('puts what is in a group inside it, and nothing on top of another', async () => {
    const { boxes, width, height } = await layoutDiagram(input);
    const box = (id: string) => boxes.get(id)!;
    const all = { x: 0, y: 0, width, height };
    expect([...boxes.keys()].sort()).toEqual(
      'cdn db empty lb net other peer private public vm'.split(' '),
    );
    for (const [outer, inner] of [
      ['net', 'public'],
      ['net', 'private'],
      ['net', 'empty'],
      ['public', 'lb'],
      ['private', 'vm'],
      ['private', 'db'],
      ['peer', 'other'],
    ]) {
      expect(contains(box(outer), box(inner))).toBe(true);
      expect(contains(all, box(outer))).toBe(true);
    }
    for (const [a, b] of [
      ['cdn', 'net'],
      ['net', 'peer'],
      ['public', 'private'],
      ['private', 'empty'],
      ['vm', 'db'],
    ]) {
      expect(overlaps(box(a), box(b))).toBe(false);
    }
  });

  it('routes edges, also between groups, but not within one', async () => {
    const { routes, boxes } = await layoutDiagram(input);
    expect(routes.map(route => !!route)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    const lb = boxes.get('lb')!;
    const [start] = routes[1]!;
    const end = routes[0]![routes[0]!.length - 1];
    expect(start.x).toBeCloseTo(lb.x + lb.width);
    expect(end.x).toBeCloseTo(lb.x);
  });

  it('puts nodes without edges in a grid', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `n${i}`);
    const { boxes } = await layoutDiagram({
      items: [{ id: 'g', items: ids.map(id => ({ id })) }],
      edges: [],
    });
    const nodes = ids.map(id => boxes.get(id)!);
    expect(new Set(nodes.map(({ x }) => x)).size).toBe(3);
    expect(new Set(nodes.map(({ y }) => y)).size).toBe(4);
    expect(nodes.every(node => contains(boxes.get('g')!, node))).toBe(true);
  });

  it('puts groups in their order, whatever way the edges go', async () => {
    const { boxes, routes } = await layoutDiagram({
      items: [
        { id: 'last', order: 5, items: [{ id: 'a' }] },
        { id: 'first', order: 0, items: [{ id: 'b' }] },
        { id: 'middle', order: 2, items: [{ id: 'c' }, { id: 'd' }] },
        { id: 'empty', order: 7, items: [] },
      ],
      edges: [
        ['a', 'b'],
        ['c', 'b'],
        ['c', 'd'],
        ['a', 'c'],
      ],
    });
    const box = (id: string) => boxes.get(id)!;
    const right = (id: string) => box(id).x + box(id).width;
    expect(right('first')).toBeLessThan(box('middle').x);
    expect(right('middle')).toBeLessThan(box('last').x);
    expect(right('last')).toBeLessThan(box('empty').x);
    expect(routes.every(Boolean)).toBe(true);
  });

  it('has nothing to lay out for an empty diagram', async () => {
    const { boxes, routes } = await layoutDiagram({ items: [], edges: [] });
    expect(boxes.size).toBe(0);
    expect(routes).toEqual([]);
  });
});

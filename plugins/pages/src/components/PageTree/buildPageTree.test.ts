import { makePage } from '../../__testUtils__';
import { PageTreeNode, buildPageTree, parentOptions } from './buildPageTree';

const titles = (nodes: PageTreeNode[]): unknown[] =>
  nodes.map(({ page, children }) =>
    children.length > 0 ? [page.title, titles(children)] : page.title,
  );

describe('buildPageTree', () => {
  it('nests pages under their parents, keeping their order', () => {
    const pages = [
      makePage({ id: 'a', title: 'A' }),
      makePage({ id: 'a1', title: 'A1', parentId: 'a' }),
      makePage({ id: 'a2', title: 'A2', parentId: 'a' }),
      makePage({ id: 'a1x', title: 'A1x', parentId: 'a1' }),
      makePage({ id: 'b', title: 'B' }),
    ];
    expect(titles(buildPageTree(pages))).toEqual([
      ['A', [['A1', ['A1x']], 'A2']],
      'B',
    ]);
  });

  it('shows pages whose parent is hidden at the top level', () => {
    const pages = [
      makePage({ id: 'c', title: 'Child', parentId: 'hidden' }),
      makePage({ id: 'r', title: 'Root' }),
    ];
    expect(titles(buildPageTree(pages))).toEqual(['Child', 'Root']);
  });

  it('keeps every page reachable when parents form a loop', () => {
    const pages = [
      makePage({ id: 'x', title: 'X', parentId: 'y' }),
      makePage({ id: 'y', title: 'Y', parentId: 'x' }),
    ];
    expect(titles(buildPageTree(pages))).toEqual([['Y', ['X']]]);
  });

  it('handles no pages', () => {
    expect(buildPageTree([])).toEqual([]);
  });
});

describe('parentOptions', () => {
  const pages = [
    makePage({ id: 'a', title: 'A' }),
    makePage({ id: 'a1', title: 'A1', parentId: 'a' }),
    makePage({ id: 'a1x', title: 'A1x', parentId: 'a1' }),
    makePage({ id: 'b', title: 'B' }),
  ];

  it('lists pages in tree order with their ancestors', () => {
    expect(parentOptions(pages)).toEqual([
      { id: 'a', label: 'A' },
      { id: 'a1', label: 'A / A1' },
      { id: 'a1x', label: 'A / A1 / A1x' },
      { id: 'b', label: 'B' },
    ]);
  });

  it('leaves out the page being moved and the pages under it', () => {
    expect(parentOptions(pages, 'a1').map(option => option.id)).toEqual([
      'a',
      'b',
    ]);
  });
});

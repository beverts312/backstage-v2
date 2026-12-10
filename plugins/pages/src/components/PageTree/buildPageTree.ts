import { Page } from '@beverts312/backstage-plugin-pages-common';

/** A page and the pages under it. */
export interface PageTreeNode {
  page: Page;
  children: PageTreeNode[];
}

/**
 * Arranges pages into a tree by `parentId`, keeping their order within each
 * level. A page whose parent is not among the pages, such as one the user
 * may not see, is shown at the top level.
 */
export function buildPageTree(pages: Page[]): PageTreeNode[] {
  const nodes = new Map<string, PageTreeNode>(
    pages.map(page => [page.id, { page, children: [] }]),
  );
  const roots: PageTreeNode[] = [];
  for (const page of pages) {
    const node = nodes.get(page.id)!;
    const parent = page.parentId ? nodes.get(page.parentId) : undefined;
    // A parent link that loops back can only come from inconsistent data;
    // breaking it at the top level keeps every page reachable.
    if (parent && !isAncestor(node, parent)) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function isAncestor(node: PageTreeNode, of: PageTreeNode): boolean {
  return node === of || node.children.some(child => isAncestor(child, of));
}

/** A page that another page can be placed under. */
export interface ParentOption {
  id: string;
  /** The page's title after those of its ancestors, such as `Ops / Runbook`. */
  label: string;
}

/**
 * The pages in tree order, as places to put a page. When `movingId` is set,
 * that page and the pages under it are left out, since a page cannot be
 * moved under itself.
 */
export function parentOptions(
  pages: Page[],
  movingId?: string,
): ParentOption[] {
  const options: ParentOption[] = [];
  const visit = (nodes: PageTreeNode[], path: string[]) => {
    for (const { page, children } of nodes) {
      if (page.id === movingId) {
        continue;
      }
      const titles = [...path, page.title];
      options.push({ id: page.id, label: titles.join(' / ') });
      visit(children, titles);
    }
  };
  visit(buildPageTree(pages), []);
  return options;
}

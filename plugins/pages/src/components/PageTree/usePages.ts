import { useApi } from '@backstage/frontend-plugin-api';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';

/** How many pages to ask for at a time. */
const PAGE_SIZE = 100;

/** The most pages the tree loads; more would not be browsable anyway. */
export const MAX_TREE_PAGES = 2000;

/**
 * Loads every page the user may see, following the list's cursors, or only
 * those attached to `entityRef`. Changing `refreshKey` loads them again.
 */
export function usePages(
  refreshKey?: unknown,
  { entityRef }: { entityRef?: string } = {},
) {
  const pagesApi = useApi(pagesApiRef);
  return useAsync(async () => {
    const pages: Page[] = [];
    let cursor: string | undefined;
    do {
      const response = await pagesApi.listPages({
        limit: PAGE_SIZE,
        cursor,
        ...(entityRef ? { entityRef } : {}),
      });
      pages.push(...response.items);
      cursor = response.nextCursor;
    } while (cursor && pages.length < MAX_TREE_PAGES);
    return { pages, truncated: cursor !== undefined };
  }, [pagesApi, refreshKey, entityRef]);
}

import { useApi } from '@backstage/frontend-plugin-api';
import { PageRevisionSummary } from '@beverts312/backstage-plugin-pages-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pagesApiRef } from '../api';

/** How many revisions to ask for at a time. */
export const REVISIONS_PAGE_SIZE = 50;

/** The most pages of revisions loaded on their own to find a revision. */
const MAX_AUTO_PAGES = 20;

interface State {
  items: PageRevisionSummary[];
  hasMore: boolean;
  loading: boolean;
  error?: Error;
}

/**
 * A page's revisions, newest first, loaded a page at a time. More are
 * loaded on their own until the list holds `selectedId` and the revision
 * before it, so the selected revision can be compared with its previous one.
 * Changing `refreshKey` starts over.
 */
export function useRevisions(
  pageId: string,
  selectedId: string | undefined,
  refreshKey?: unknown,
) {
  const pagesApi = useApi(pagesApiRef);
  const [state, setState] = useState<State>({
    items: [],
    hasMore: true,
    loading: true,
  });
  const generation = useRef(0);
  const autoPages = useRef(0);

  const load = useCallback(
    async (offset: number, current: PageRevisionSummary[]) => {
      const mine = generation.current;
      setState(s => ({ ...s, loading: true, error: undefined }));
      try {
        const { items } = await pagesApi.listRevisions(pageId, {
          limit: REVISIONS_PAGE_SIZE,
          offset,
        });
        if (mine === generation.current) {
          setState({
            items: [...current, ...items],
            hasMore: items.length === REVISIONS_PAGE_SIZE,
            loading: false,
          });
        }
      } catch (error) {
        if (mine === generation.current) {
          setState(s => ({ ...s, loading: false, error: error as Error }));
        }
      }
    },
    [pagesApi, pageId],
  );

  useEffect(() => {
    generation.current++;
    autoPages.current = 0;
    setState({ items: [], hasMore: true, loading: true });
    load(0, []);
  }, [load, refreshKey]);

  const { items, hasMore, loading, error } = state;
  const index = selectedId
    ? items.findIndex(item => item.id === selectedId)
    : -1;
  const needMore =
    selectedId !== undefined &&
    hasMore &&
    (index === -1 || index === items.length - 1);

  useEffect(() => {
    if (
      needMore &&
      !loading &&
      !error &&
      items.length > 0 &&
      autoPages.current < MAX_AUTO_PAGES
    ) {
      autoPages.current++;
      load(items.length, items);
    }
  }, [needMore, loading, error, items, load]);

  const loadMore = useCallback(() => {
    if (!loading && hasMore) {
      load(items.length, items);
    }
  }, [loading, hasMore, items, load]);

  /**
   * The revision before the selected one: `null` when it is the first
   * revision, `undefined` while that is not known yet.
   */
  let previous: PageRevisionSummary | null | undefined;
  if (index !== -1) {
    if (index + 1 < items.length) {
      previous = items[index + 1];
    } else if (!hasMore) {
      previous = null;
    }
  }

  return { items, hasMore, loading, error, loadMore, previous };
}

import {
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { PAGES_PAGE_RESOURCE_TYPE } from '@beverts312/backstage-plugin-pages-common';
import { RiFileTextLine } from '@remixicon/react';

/** The search document type of pages; see the search collator. */
const PAGES_SEARCH_TYPE = PAGES_PAGE_RESOURCE_TYPE;

/** Shows pages in search results. */
export const pagesSearchResultListItem = SearchResultListItemBlueprint.make({
  params: {
    icon: <RiFileTextLine size={24} />,
    predicate: result => result.type === PAGES_SEARCH_TYPE,
    component: () =>
      import('./components/PageSearchResultListItem').then(
        m => m.PageSearchResultListItem,
      ),
  },
});

/** Adds "Pages" to the search page's result types. */
export const pagesSearchResultType = SearchFilterResultTypeBlueprint.make({
  params: {
    value: PAGES_SEARCH_TYPE,
    name: 'Pages',
    icon: <RiFileTextLine size={20} />,
  },
});

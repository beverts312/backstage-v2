import {
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { GLOSSARY_TERM_RESOURCE_TYPE } from '@beverts312/backstage-plugin-glossary-common';
import { RiBookOpenLine } from '@remixicon/react';

/** The search document type of glossary terms; see the search collator. */
const GLOSSARY_SEARCH_TYPE = GLOSSARY_TERM_RESOURCE_TYPE;

/** Shows glossary terms in search results. */
export const glossarySearchResultListItem = SearchResultListItemBlueprint.make({
  params: {
    icon: <RiBookOpenLine size={24} />,
    predicate: result => result.type === GLOSSARY_SEARCH_TYPE,
    component: () =>
      import('./components/GlossarySearchResultListItem').then(
        m => m.GlossarySearchResultListItem,
      ),
  },
});

/** Adds "Glossary" to the search page's result types. */
export const glossarySearchResultType = SearchFilterResultTypeBlueprint.make({
  params: {
    value: GLOSSARY_SEARCH_TYPE,
    name: 'Glossary',
    icon: <RiBookOpenLine size={20} />,
  },
});

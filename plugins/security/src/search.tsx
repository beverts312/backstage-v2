import {
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { RiShieldCheckLine } from '@remixicon/react';

/** The search document type of policies; see the search collator. */
const POLICY_SEARCH_TYPE = 'security-policy';

/** Shows policies in search results. */
export const policySearchResultListItem = SearchResultListItemBlueprint.make({
  params: {
    icon: <RiShieldCheckLine size={24} />,
    predicate: result => result.type === POLICY_SEARCH_TYPE,
    component: () =>
      import('./components/PolicySearchResultListItem').then(
        m => m.PolicySearchResultListItem,
      ),
  },
});

/** Adds "Security policies" to the search page's result types. */
export const policySearchResultType = SearchFilterResultTypeBlueprint.make({
  params: {
    value: POLICY_SEARCH_TYPE,
    name: 'Security policies',
    icon: <RiShieldCheckLine size={20} />,
  },
});

import { createExtensionTester } from '@backstage/frontend-test-utils';
import {
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { pagesPlugin } from './plugin';
import { pagesSearchResultListItem, pagesSearchResultType } from './search';

describe('pages search extensions', () => {
  it('are part of the plugin', () => {
    expect(
      pagesPlugin.getExtension('search-result-list-item:pages'),
    ).toBeDefined();
    expect(
      pagesPlugin.getExtension('search-filter-result-type:pages'),
    ).toBeDefined();
  });

  it('renders only pages', () => {
    const item = createExtensionTester(pagesSearchResultListItem).get(
      SearchResultListItemBlueprint.dataRefs.item,
    );
    const result = (type: string) => ({
      type,
      document: { title: 'Onboarding', text: '', location: '/pages/1' },
    });
    expect(item.predicate?.(result('pages-page'))).toBe(true);
    expect(item.predicate?.(result('software-catalog'))).toBe(false);
  });

  it('adds a Pages result type', () => {
    const resultType = createExtensionTester(pagesSearchResultType).get(
      SearchFilterResultTypeBlueprint.dataRefs.resultType,
    );
    expect(resultType).toMatchObject({
      value: 'pages-page',
      name: 'Pages',
    });
  });
});

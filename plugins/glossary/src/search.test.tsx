import { createExtensionTester } from '@backstage/frontend-test-utils';
import {
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { glossaryPlugin } from './plugin';
import {
  glossarySearchResultListItem,
  glossarySearchResultType,
} from './search';

describe('glossary search extensions', () => {
  it('are part of the plugin', () => {
    expect(
      glossaryPlugin.getExtension('search-result-list-item:glossary'),
    ).toBeDefined();
    expect(
      glossaryPlugin.getExtension('search-filter-result-type:glossary'),
    ).toBeDefined();
  });

  it('renders only glossary terms', () => {
    const item = createExtensionTester(glossarySearchResultListItem).get(
      SearchResultListItemBlueprint.dataRefs.item,
    );
    const result = (type: string) => ({
      type,
      document: { title: 'SLO', text: '', location: '/glossary/slo' },
    });
    expect(item.predicate?.(result('glossary-term'))).toBe(true);
    expect(item.predicate?.(result('software-catalog'))).toBe(false);
  });

  it('adds a Glossary result type', () => {
    const resultType = createExtensionTester(glossarySearchResultType).get(
      SearchFilterResultTypeBlueprint.dataRefs.resultType,
    );
    expect(resultType).toMatchObject({
      value: 'glossary-term',
      name: 'Glossary',
    });
  });
});

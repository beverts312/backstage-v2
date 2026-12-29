import {
  createExtensionTester,
  renderInTestApp,
} from '@backstage/frontend-test-utils';
import {
  SearchFilterResultTypeBlueprint,
  SearchResultListItemBlueprint,
} from '@backstage/plugin-search-react/alpha';
import { screen } from '@testing-library/react';
import { PolicySearchResultListItem } from './components/PolicySearchResultListItem';
import { securityPlugin } from './plugin';
import { policySearchResultListItem, policySearchResultType } from './search';

const result = {
  title: 'Databases are backed up (EX_DB_01)',
  text: 'EX_DB_01\nResilience\nBackups are kept for 7 days.',
  location: '/security/policies/EX_DB_01',
  category: 'Resilience',
  severity: 'critical',
  state: 'enabled',
  summary: 'Backups are kept for 7 days.',
};

describe('security search extensions', () => {
  it('are part of the plugin, for policies only', () => {
    expect(
      securityPlugin.getExtension('search-result-list-item:security'),
    ).toBeDefined();
    expect(
      securityPlugin.getExtension('search-filter-result-type:security'),
    ).toBeDefined();
    const item = createExtensionTester(policySearchResultListItem).get(
      SearchResultListItemBlueprint.dataRefs.item,
    );
    expect(
      item.predicate?.({ type: 'security-policy', document: result }),
    ).toBe(true);
    expect(
      item.predicate?.({ type: 'software-catalog', document: result }),
    ).toBe(false);
    expect(
      createExtensionTester(policySearchResultType).get(
        SearchFilterResultTypeBlueprint.dataRefs.resultType,
      ),
    ).toMatchObject({ value: 'security-policy', name: 'Security policies' });
  });

  it('show a policy with its category and severity', async () => {
    await renderInTestApp(<PolicySearchResultListItem result={result} />);
    expect(
      screen.getByRole('link', { name: 'Databases are backed up (EX_DB_01)' }),
    ).toHaveAttribute('href', '/security/policies/EX_DB_01');
    expect(
      screen.getByText('Backups are kept for 7 days.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Security policy · Resilience · Critical'),
    ).toBeInTheDocument();
  });

  it('say so if the policy is not in use, and highlight what matches', async () => {
    await renderInTestApp(
      <PolicySearchResultListItem
        result={{ ...result, state: 'draft' } as typeof result}
        highlight={{
          preTag: '<em>',
          postTag: '</em>',
          fields: {
            title: '<em>Databases</em> are backed up (EX_DB_01)',
            text: 'Backups of <em>databases</em>',
          },
        }}
      />,
    );
    expect(
      screen.getByText('Security policy · Resilience · Critical · Draft'),
    ).toBeInTheDocument();
    expect(
      [...document.querySelectorAll('mark')].map(mark => mark.textContent),
    ).toEqual(['Databases', 'databases']);
  });
});

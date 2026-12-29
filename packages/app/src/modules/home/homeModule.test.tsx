import { screen } from '@testing-library/react';
import { renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import contactsPlugin from '@beverts312/backstage-plugin-contacts';
import homePlugin from '@backstage/plugin-home/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import { homeModule } from './homeModule';

const entity = (kind: string, name: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default' },
  spec: { owner: 'user:default/guest' },
});

describe('homeModule', () => {
  it('shows search, starred entities, birthdays, links and systems, and cannot be edited', async () => {
    renderTestApp({
      features: [
        catalogPlugin,
        contactsPlugin,
        searchPlugin,
        homePlugin,
        homeModule,
      ],
      initialRouteEntries: ['/home'],
      apis: [
        [
          catalogApiRef,
          catalogApiMock({
            entities: [
              entity('System', 'lighting'),
              entity('Component', 'website'),
            ],
          }),
        ],
      ],
    });

    expect(
      await screen.findByText('lighting', {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Systems')).toBeInTheDocument();
    expect(
      await screen.findByText('Your Starred Entities'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Upcoming birthdays')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Backstage project/ }),
    ).toHaveAttribute(
      'href',
      'https://github.com/users/beverts312/projects/3/views/7',
    );
    expect(await screen.findByTestId('search-bar-next')).toBeVisible();
    expect(screen.queryByText('website')).not.toBeInTheDocument();

    // The customizable layout shows this button when no widgets are saved.
    expect(
      screen.queryByRole('button', { name: 'Add widget' }),
    ).not.toBeInTheDocument();
  }, 30000);
});

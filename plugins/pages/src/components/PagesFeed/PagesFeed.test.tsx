import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { mockApis, renderInTestApp } from '@backstage/frontend-test-utils';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen } from '@testing-library/react';
import { CATALOG_ENTITIES, makePage, mockPagesApi } from '../../__testUtils__';
import { pagesApiRef } from '../../api';
import { PagesFeed, PagesFeedNotConfigured } from './PagesFeed';

function render(element: JSX.Element, api = mockPagesApi()) {
  return renderInTestApp(element, {
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [
      [pagesApiRef, api],
      mockApis.permission(),
      catalogApiMock({ entities: CATALOG_ENTITIES }),
    ],
  });
}

describe('PagesFeed', () => {
  it('lists the newest published pages with their date and owner', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({
      items: [
        makePage({
          id: 'a',
          title: 'Release 2.0',
          publishedAt: '2026-12-01T10:00:00.000Z',
        }),
      ],
    });
    await render(
      <PagesFeed labels={['news', 'ops']} match="all" count={3} />,
      api,
    );

    expect(
      await screen.findByRole('link', { name: 'Release 2.0' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /sre/ })).toHaveAttribute(
      'href',
      '/catalog/default/group/sre',
    );
    expect(api.listPages).toHaveBeenCalledWith({
      labels: ['news', 'ops'],
      match: 'all',
      sort: 'published',
      status: 'published',
      limit: 3,
    });
  });

  it('can hide the owner and date', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({
      items: [makePage({ id: 'a', title: 'Release 2.0' })],
    });
    await render(
      <PagesFeed labels={['news']} showOwner={false} showDate={false} />,
      api,
    );
    await screen.findByText('Release 2.0');
    expect(screen.queryByRole('link', { name: /sre/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/2026/)).not.toBeInTheDocument();
  });

  it('says so when no pages have the labels', async () => {
    await render(<PagesFeed labels={['news']} />);
    expect(await screen.findByText('No pages to show yet')).toBeInTheDocument();
  });

  it('shows the error when the pages cannot be loaded', async () => {
    const api = mockPagesApi();
    api.listPages.mockRejectedValue(new Error('backend down'));
    await render(<PagesFeed labels={['news']} />, api);
    expect((await screen.findAllByText(/backend down/)).length).toBeGreaterThan(
      0,
    );
  });

  it('asks for labels when none are set', async () => {
    await render(<PagesFeedNotConfigured />);
    expect(await screen.findByText(/labels/)).toBeInTheDocument();
  });
});

import { screen, within } from '@testing-library/react';
import {
  makePage,
  mockPagesApi,
  renderPages,
  responseError,
} from '../../__testUtils__';

describe('PagesIndexPage', () => {
  it('shows the empty state when there are no pages', async () => {
    const api = mockPagesApi();
    renderPages('/pages', api);
    expect(await screen.findByText('No pages yet')).toBeInTheDocument();
  });

  it('shows the pages as a tree linking to each page', async () => {
    const api = mockPagesApi();
    api.listPages.mockResolvedValue({
      items: [
        makePage({ id: 'a', title: 'Architecture' }),
        makePage({ id: 'b', title: 'Backups', parentId: 'a' }),
        makePage({ id: 'c', title: 'Onboarding', status: 'draft' }),
      ],
    });
    renderPages('/pages', api);

    const tree = await screen.findByRole('navigation', { name: 'Pages' });
    const architecture = within(tree)
      .getByRole('link', { name: 'Architecture' })
      .closest('li')!;
    expect(
      within(architecture).getByRole('link', { name: 'Backups' }),
    ).toHaveAttribute('href', '/pages/b');
    const onboarding = within(tree)
      .getByRole('link', { name: 'Onboarding' })
      .closest('li')!;
    expect(onboarding).toHaveTextContent('Draft');
  });

  it('follows the list cursor to load every page', async () => {
    const api = mockPagesApi();
    api.listPages
      .mockResolvedValueOnce({
        items: [makePage({ id: 'a', title: 'First' })],
        nextCursor: 'next',
      })
      .mockResolvedValueOnce({
        items: [makePage({ id: 'b', title: 'Second' })],
      });
    renderPages('/pages', api);

    expect(await screen.findByRole('link', { name: 'Second' })).toBeVisible();
    expect(api.listPages).toHaveBeenNthCalledWith(1, {
      limit: 100,
      cursor: undefined,
    });
    expect(api.listPages).toHaveBeenNthCalledWith(2, {
      limit: 100,
      cursor: 'next',
    });
  });

  it('shows an error', async () => {
    const api = mockPagesApi();
    api.listPages.mockRejectedValue(
      await responseError(500, 'Error', 'Database is down'),
    );
    renderPages('/pages', api);
    expect(
      await screen.findByText(/Database is down/, { exact: false }),
    ).toBeInTheDocument();
  });
});

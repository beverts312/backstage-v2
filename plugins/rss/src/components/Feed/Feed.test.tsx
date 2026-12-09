import { screen } from '@testing-library/react';
import {
  makeFeedItems,
  makeItem,
  mockRssApi,
  renderWithRss,
} from '../../__testUtils__';
import { Feed } from './Feed';
import { FeedNotConfigured } from './FeedNotConfigured';

describe('Feed', () => {
  it('shows items as links with their date, author and summary', async () => {
    await renderWithRss(<Feed feed="releases" />, mockRssApi());

    const link = await screen.findByRole('link', { name: 'Release 1.0' });
    expect(link).toHaveAttribute('href', 'https://example.test/releases/1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/Ada/)).toBeInTheDocument();
    expect(screen.getByText('1.0', { selector: 'strong' })).toBeInTheDocument();
  });

  it('asks the API for the requested count', async () => {
    const api = mockRssApi();
    await renderWithRss(<Feed feed="releases" count={3} />, api);
    await screen.findByText('Release 1.0');
    expect(api.listFeedItems).toHaveBeenCalledWith('releases', { limit: 3 });
  });

  it('hides summaries when asked', async () => {
    await renderWithRss(
      <Feed feed="releases" showSummaries={false} />,
      mockRssApi(),
    );
    await screen.findByText('Release 1.0');
    expect(screen.queryByText(/Notes for/)).not.toBeInTheDocument();
  });

  it('says so when the feed has no items', async () => {
    const api = mockRssApi(undefined, {
      releases: makeFeedItems({ items: [] }),
    });
    await renderWithRss(<Feed feed="releases" />, api);
    expect(
      await screen.findByText('No items in this feed'),
    ).toBeInTheDocument();
  });

  it('notes when the items are cached because the refresh failed', async () => {
    const api = mockRssApi(undefined, {
      releases: makeFeedItems({ stale: true }),
    });
    await renderWithRss(<Feed feed="releases" />, api);
    expect(await screen.findByRole('status')).toHaveTextContent(
      /could not be refreshed/,
    );
    expect(screen.getByText('Release 1.0')).toBeInTheDocument();
  });

  it('does not show the stale note for fresh items', async () => {
    await renderWithRss(<Feed feed="releases" />, mockRssApi());
    await screen.findByText('Release 1.0');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows an error panel when the request fails', async () => {
    await renderWithRss(<Feed feed="missing" />, mockRssApi());
    expect(
      await screen.findByText('Error: no feed missing', { selector: 'h6' }),
    ).toBeInTheDocument();
  });

  it('lists several items in order', async () => {
    const api = mockRssApi(undefined, {
      releases: makeFeedItems({
        items: [
          makeItem({ title: 'Newer', link: 'https://example.test/2' }),
          makeItem({ title: 'Older', link: 'https://example.test/1' }),
        ],
      }),
    });
    await renderWithRss(<Feed feed="releases" />, api);
    const links = await screen.findAllByRole('link');
    expect(links.map(l => l.textContent)).toEqual(['Newer', 'Older']);
  });
});

describe('FeedNotConfigured', () => {
  it('tells the user which config to set', async () => {
    await renderWithRss(<FeedNotConfigured />, mockRssApi());
    expect(screen.getByText('feed')).toBeInTheDocument();
  });
});

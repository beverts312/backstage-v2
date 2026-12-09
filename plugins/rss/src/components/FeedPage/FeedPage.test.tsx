import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeFeedItems,
  makeItem,
  mockRssApi,
  renderRss,
} from '../../__testUtils__';

const FEEDS = [
  { id: 'releases', title: 'Releases' },
  { id: 'status', title: 'Status' },
];

function twoFeeds() {
  return mockRssApi(FEEDS, {
    releases: makeFeedItems(),
    status: makeFeedItems(
      {
        items: [
          makeItem({
            title: 'Incident resolved',
            link: 'https://example.test/s/1',
          }),
        ],
      },
      FEEDS[1],
    ),
  });
}

describe('FeedPage', () => {
  it('shows the first feed by default', async () => {
    const api = twoFeeds();
    await renderRss('/rss', api);
    expect(
      await screen.findByRole('heading', { name: 'Releases' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Release 1.0')).toBeInTheDocument();
    expect(api.listFeedItems).toHaveBeenCalledWith('releases', { limit: 25 });
  });

  it('shows the feed named in the query', async () => {
    await renderRss('/rss?feed=status', twoFeeds());
    expect(await screen.findByText('Incident resolved')).toBeInTheDocument();
  });

  it('falls back to the first feed for an unknown id', async () => {
    await renderRss('/rss?feed=nope', twoFeeds());
    expect(await screen.findByText('Release 1.0')).toBeInTheDocument();
  });

  it('switches feeds with the picker', async () => {
    await renderRss('/rss', twoFeeds());
    await screen.findByText('Release 1.0');
    await userEvent.click(screen.getByRole('button', { name: /Feed/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Status' }),
    );
    expect(await screen.findByText('Incident resolved')).toBeInTheDocument();
  });

  it('has no picker with a single feed', async () => {
    await renderRss('/rss', mockRssApi());
    await screen.findByText('Release 1.0');
    expect(
      screen.queryByRole('button', { name: /Feed/ }),
    ).not.toBeInTheDocument();
  });

  it('explains how to configure feeds when there are none', async () => {
    await renderRss('/rss', mockRssApi([], {}));
    expect(
      await screen.findByText(/No feeds are configured/),
    ).toBeInTheDocument();
  });
});

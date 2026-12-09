# @beverts312/backstage-plugin-rss

Shows RSS and Atom feeds in Backstage: a news page with the feeds an admin
has configured, and a home page widget with the newest items of one feed.
Good for release notes, status pages, blogs and security advisories.

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-rss-backend`, which fetches, sanitizes and
caches the feeds, so the browser never contacts the feed's server.

## Installation

```bash
yarn --cwd packages/app add @beverts312/backstage-plugin-rss
```

Apps that use package discovery (`app.packages: all`) pick it up
automatically. Feeds are configured in the app config, see the
[backend README](../rss-backend/README.md#configuration).

## News page

The plugin adds a page at `/rss`, with a **News** sidebar item. It shows the
newest 25 items of one feed, and a picker when more than one feed is
configured. The selected feed is kept in the URL:

| Parameter | Meaning                                          |
| --------- | ------------------------------------------------ |
| `feed`    | A feed id from `rss.feeds`; the first when unset |

When the backend could not refresh a feed, the page shows the last items it
has, with a note.

## Home page widget

With `@backstage/plugin-home`, a widget can be added to the home page:

| Extension                   | Component name | Config                                                            |
| --------------------------- | -------------- | ----------------------------------------------------------------- |
| `home-page-widget:rss/feed` | `RssFeed`      | `feed` (a feed id, required), `count` (5), `showSummaries` (true) |

Set `feed` in the extension's config and use the component name in the home
page's `defaultConfig` to place it:

```yaml
app:
  extensions:
    - home-page-widget:rss/feed:
        config:
          feed: backstage-releases
          count: 5
    - page:home:
        config:
          path: /home
          defaultConfig:
            - component: RssFeed
              column: 0
              row: 0
              width: 6
              height: 8
```

The widget shows one feed. Until `feed` is set, it says which config to set.

## Components

For use in other plugins. They need the plugin's API, so install the plugin in
the app.

| Export     | Description                                                                |
| ---------- | -------------------------------------------------------------------------- |
| `Feed`     | The newest items of a feed by id: `feed`, `count`, `showSummaries`         |
| `FeedList` | A list of items you already have: `items`, `showSummaries`, `emptyMessage` |
| `FeedItem` | One item: `item`, `showSummary`                                            |
| `FeedPage` | The whole news page                                                        |

`rssApiRef` and `RssClient` give access to the backend API directly.

Summaries are HTML. The backend sanitizes them, so only render items that
came from it.

## Development

```bash
yarn start                                  # in this package: the dev app
yarn workspace dev-backend start            # alongside: example feeds, mock users
```

The dev app is at http://localhost:3000. Pick a user, then open `/rss` or
`/home`. The dev backend serves two example feeds from itself
(`packages/dev-backend/src/seed/rssFixtures.ts`), an RSS 2.0 feed of releases
and an Atom feed of status updates, so no internet is needed.

## E2E tests

Playwright tests in `e2e-tests/` run against the dev app and
`packages/dev-backend` on their own ports (3003 and 7010):

```bash
yarn playwright test --project @beverts312/backstage-plugin-rss
```

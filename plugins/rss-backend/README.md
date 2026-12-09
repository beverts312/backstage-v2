# rss-backend

The backend of the RSS plugin. It fetches the feeds listed in the app config,
parses RSS 2.0 and Atom, sanitizes the items, caches them, and serves them to
the frontend.

Users cannot make it fetch an address: only the URLs in `rss.feeds` are ever
requested.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-rss-backend'));
```

Install the frontend plugin, `@beverts312/backstage-plugin-rss`, in the app.

## Configuration

```yaml
rss:
  # How long a fetched feed is served from cache, in minutes. Default 15.
  cacheTtlMinutes: 15
  feeds:
    - id: backstage-releases # used by the API and the home page widget
      title: Backstage releases
      url: https://github.com/backstage/backstage/releases.atom
```

Feed ids must be unique and URLs must be `http` or `https`. A bad config stops
the backend from starting. Feeds that need authentication are not supported.

| Key                        | Description                                             |
| -------------------------- | ------------------------------------------------------- |
| `rss.feeds[].id`           | Stable id used in the API and widget config             |
| `rss.feeds[].title`        | Name shown in the UI                                    |
| `rss.feeds[].url`          | The RSS 2.0 or Atom document                            |
| `rss.cacheTtlMinutes`      | Cache time, default 15                                  |
| `rss.allowPrivateNetworks` | Local development and tests only; see [Safety](#safety) |

## API

All routes need a signed-in user, except `/health`. There are no
permissions: any signed-in user may read every configured feed.

| Route                                | Description                                        |
| ------------------------------------ | -------------------------------------------------- |
| `GET /health`                        | Liveness, no authentication                        |
| `GET /feeds`                         | The configured feeds, `id` and `title` only        |
| `GET /feeds/{feedId}/items?limit=10` | The newest items, at most 50 (`limit`, default 10) |

An item has `title`, `link`, `publishedAt`, `author` and `summary`. The
response also has `fetchedAt` and `stale`. Feed URLs are never returned.

The OpenAPI spec is `src/schema/openapi.yaml`. After changing it, run
`yarn generate` to update the server code here and the client in
`rss-common`; a test fails when they differ.

## Caching and failures

A feed is fetched on the first request and again once its cache is older than
`cacheTtlMinutes`. Requests that arrive while a feed is being fetched wait for
that one fetch. The parsed items are kept in the backend cache service for 24
hours.

When a refresh fails, the last cached items are returned with `stale: true`.
When there is nothing cached, the response is a 503, and the details are only
in the backend log.

## Safety

- **Network.** Requests to loopback, private, link-local and other
  non-public addresses are refused. The address is checked when the socket
  connects, so a hostname whose DNS answer changes cannot get around it, and
  again for each of at most 3 redirects. Set `rss.allowPrivateNetworks: true`
  only for local development and tests; the backend logs a warning when it is
  on.
- **Limits.** A feed has 10 seconds and 2 MiB. Other content types than XML or
  plain text are rejected.
- **Content.** Summaries are sanitized to a few inline tags (`a`, `p`, `br`,
  lists, `em`, `strong`, `code`, `pre`) and `http`, `https` and `mailto`
  links, which open in a new tab with `rel="noopener noreferrer"`. Summaries
  over 1000 characters are cut to plain text. Titles and authors are plain
  text.

## Development

```bash
yarn start    # in this package: a standalone backend with mock auth
yarn test
```

`packages/dev-backend` runs this plugin with two example feeds, for the
frontend and the e2e tests.

# search-backend-module-pages

Indexes published pages for Backstage search, as documents of type
`pages-page`.

Each document has:

- `title`: the page's title;
- `text`: the page's published content as plain text, with blocks on separate
  lines;
- `location`: `/pages/:pageId`;
- `pageId`, `ownerRef`, `entityRef` (when the page is attached to a catalog
  entity) and `updatedAt`, for the pages search result item.

Only published pages are indexed, and always their published revision, never a
newer draft. Pages are read from the pages backend with the search backend's
own credentials, so every published page is indexed. Each document carries the
page's id, and the collator declares `pages.page.read` as its visibility
permission, so the search backend only shows a user the pages they may read.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-search-backend-module-pages'));
```

The pages frontend plugin adds the matching result item and a "Pages" result
type filter to the search page.

## Configuration

Pages are indexed every 10 minutes by default, so a page appears in search
shortly after it is published. To change that:

```yaml
search:
  collators:
    pages:
      schedule:
        frequency: { minutes: 30 }
        timeout: { minutes: 15 }
        initialDelay: { seconds: 3 }
```

## Development

Run `yarn start` in this directory for a backend with the pages backend,
search (with the in-memory Lunr engine) and this collator. Create and publish
a page with the pages API, then query
`http://localhost:7007/api/search/query?term=...`.

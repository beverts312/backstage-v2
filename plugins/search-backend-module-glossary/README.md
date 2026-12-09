# search-backend-module-glossary

Indexes glossary terms for Backstage search, as documents of type
`glossary-term`.

Each document has:

- `title`: the term's name with its acronyms, such as
  `Service Level Objective (SLO)`. The Postgres engine weights the title above
  the text, so a search for `SLO` ranks that term above terms that only
  mention it;
- `text`: all its names, then its definition as plain text;
- `location`: `/glossary/:slug`;
- `name`, `acronyms`, `synonyms`, `summary` (the definition's first line),
  `slug` and `ownerRef`, for the glossary's search result item.

Terms are read from the glossary backend with the search backend's own
credentials, so every term is indexed. Each document carries the term's id,
and the collator declares `glossary.term.read` as its visibility permission,
so the search backend only shows a user the terms they may read.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-search-backend-module-glossary'),
);
```

The glossary frontend plugin adds the matching result item and a "Glossary"
result type filter to the search page.

## Configuration

Terms are indexed every 10 minutes by default. To change that:

```yaml
search:
  collators:
    glossary:
      schedule:
        frequency: { minutes: 30 }
        timeout: { minutes: 15 }
        initialDelay: { seconds: 3 }
```

## Development

Run `yarn start` in this directory for a backend with the glossary, search
(using the in-memory Lunr engine) and this collator, with mocked auth and
permissions. Add terms through `POST /api/glossary/terms`, wait a few seconds
for indexing, then query `/api/search/query?term=...`.

`packages/dev-backend` also runs this collator, with example terms and the
real permission policy, and indexes every 10 seconds. Use it with the glossary
dev app to try the search page.

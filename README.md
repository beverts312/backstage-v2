# [Backstage](https://backstage.io)

This is your newly scaffolded Backstage App, Good Luck!

To start the app, run:

```sh
yarn install
yarn start
```

## Plugins

- **Glossary** (`/glossary`): the organisation's terms and acronyms, kept up
  to date through reviewed suggestions, and searchable. See
  [plugins/glossary](plugins/glossary/README.md),
  [plugins/glossary-backend](plugins/glossary-backend/README.md) and
  [plugins/search-backend-module-glossary](plugins/search-backend-module-glossary/README.md).
- **Pages**: see [plugins/pages](plugins/pages).

`packages/dev-backend` runs these plugins with example data and mock users, for
working on them without signing in through Google.

## Tests

```sh
yarn test       # unit tests
yarn test:e2e   # Playwright; starts the app and the dev backend as needed
```

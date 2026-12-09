# glossary

Browse the organisation's glossary of terms, acronyms and their definitions.

## Pages

- `/glossary`: the index. Search names, aliases and definitions; jump to a
  letter; filter by owning group. The filters are kept in the URL
  (`?q=`, `?letter=`, `?owner=`, `?page=`), so a filtered list can be shared.
- `/glossary/:slug`: a term, with its Markdown definition, aliases, related
  terms, owner and last update. **History** lists its revisions.

## API

`glossaryApiRef` gives access to the glossary backend through
`GlossaryClient`, which wraps the client generated from the backend's
OpenAPI spec. The plugin registers it; other plugins can use it to read terms.

The owner filter and owner links use the catalog, so the app needs the
catalog plugin.

## Development

The plugin is part of the app: run `yarn start` in the root directory and go
to [/glossary](http://localhost:3000/glossary).

To work on the plugin alone, run `yarn start` in
`plugins/glossary-backend` (a backend with mocked auth and permissions), add
some terms with its API, then run `yarn start` in this directory.

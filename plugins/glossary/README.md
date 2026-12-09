# glossary

Browse the organisation's glossary of terms, acronyms and their definitions.

## Pages

- `/glossary`: the index. Search names, aliases and definitions; jump to a
  letter; filter by owning group. The filters are kept in the URL
  (`?q=`, `?letter=`, `?owner=`, `?page=`), so a filtered list can be shared.
- `/glossary/:slug`: a term, with its Markdown definition, aliases, related
  terms, owner and last update. **History** lists its revisions, and any
  open suggestions for the term are listed.
- `/glossary/new` and `/glossary/:slug/edit`: create or edit a term, or, for
  those who may not change it directly, suggest the change for review.
- `/glossary/reviews`: **Awaiting my review** lists the open change requests
  you may approve or reject; **My proposals** lists your own, filtered by
  status. The index's **Reviews** button shows how many await you.
- `/glossary/change-requests/:id`: a change request, with a field-level diff
  against the version it was based on, and its conversation. Reviewers can
  approve or reject it (rejecting needs a comment); its author can withdraw
  it. Approve is disabled once the term has changed since the suggestion.

## Search

With `@internal/backstage-plugin-search-backend-module-glossary` installed in
the backend, terms show up in Backstage search. The plugin adds a result item
for them (name and acronyms, other names, and the start of the definition)
and a **Glossary** result type to the search page's filters.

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

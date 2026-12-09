# glossary

Browse the organisation's glossary of terms, acronyms and their definitions,
and keep it up to date: owners edit their terms, and anyone else suggests
changes for them to review.

## Installation

The app discovers the plugin with `app.packages: all`. Otherwise add it to
the app's features:

```ts
import glossaryPlugin from '@beverts312/backstage-plugin-glossary';

createApp({ features: [glossaryPlugin /* , ... */] });
```

It needs the glossary backend, `@beverts312/backstage-plugin-glossary-backend`,
and the catalog plugin, for the owner filter and owner links. For search,
install `@beverts312/backstage-plugin-search-backend-module-glossary` in the
backend.

## Permissions

The pages follow the backend's permissions (see the backend README):

- those who may create terms see **New term**; others see **Propose a term**,
  which sends the term for review;
- a term's owners and glossary admins see **Edit** and **Delete**; others see
  **Suggest an edit** and **Suggest deletion**;
- **Approve** and **Reject** show for those who may review a request, never
  for its author.

## Pages

- `/glossary`: the index. Search names, aliases and definitions; jump to a
  letter; filter by owning group. The filters are kept in the URL
  (`?q=`, `?letter=`, `?owner=`, `?page=`), so a filtered list can be shared.
- `/glossary/:slug`: a term, with its Markdown definition, aliases, related
  terms, owner and last update. **History** lists its revisions, and any
  open suggestions for the term are listed.
- `/glossary/new` and `/glossary/:slug/edit`: create or edit a term, or, for
  those who may not change it directly, suggest the change for review.
- `/glossary/import`: for glossary admins (`glossary.term.create`), create
  and update terms in bulk from a CSV file. Choose or paste a file, **Preview**
  what it will do, then **Import**. The index shows an **Import** button to
  those who may use it. See [CSV import](#csv-import).
- `/glossary/reviews`: **Awaiting my review** lists the open change requests
  you may approve or reject; **My proposals** lists your own, filtered by
  status. The index's **Reviews** button shows how many await you.
- `/glossary/change-requests/:id`: a change request, with a field-level diff
  against the version it was based on, and its conversation. Reviewers can
  approve or reject it (rejecting needs a comment); its author can withdraw
  it. Approve is disabled once the term has changed since the suggestion.

## CSV import

The first row names the columns, in any order and any case:

| Column       | Required | Contents                                                                |
| ------------ | -------- | ----------------------------------------------------------------------- |
| `name`       | yes      | The term. A row whose name matches an existing term's name updates it.  |
| `definition` | yes      | Markdown. Quote it to use commas, quotes or line breaks.                |
| `owner`      | yes      | A user or group, such as `group:sre` or `user:default/ada`.             |
| `acronyms`   | no       | Acronyms, separated by `;`.                                             |
| `synonyms`   | no       | Other names, separated by `;`.                                          |
| `related`    | no       | Names of related terms, separated by `;`: other rows or existing terms. |

```csv
name,definition,owner,acronyms,synonyms,related
Service Level Objective,A target value for a **service level indicator**.,group:sre,SLO,reliability target,Service Level Indicator
Service Level Indicator,"A measure of a service's behaviour, such as latency.",group:sre,SLI,,
```

- An import is all or nothing: if any row has a problem, nothing is written,
  and every problem is listed with its row number.
- Imported changes apply directly, without review. An updated term gets a new
  revision only if its content changed; open suggestions for it become stale.
- Related terms are linked both ways. An updated term keeps its links to terms
  that are not in the file.
- Up to 1000 terms per file.

## Search

With `@beverts312/backstage-plugin-search-backend-module-glossary` installed in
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

To work on the plugin alone, run `yarn start` in `packages/dev-backend`, then
in this directory. The dev backend has example terms, open change requests
and three users, and runs the app's real permission policy, so the dev app
asks which user to sign in as:

- **Ada Admin**, a glossary admin, may do anything;
- **Alice Owner** is in SRE, which owns most example terms, so she may edit
  them and review suggestions for them;
- **Bob Reader** is in no group, so he may only suggest changes.

Open any page with `?switch-user` to sign in as someone else.

## E2E tests

`e2e-tests/glossary.test.ts` browses the glossary A–Z, proposes a term as Bob,
approves it as Ada, imports terms from CSV as Ada, checks Bob cannot import,
then finds the approved term through search. Run it from the root:

```sh
yarn test:e2e --project @beverts312/backstage-plugin-glossary
```

Playwright starts the dev backend and the dev app on ports 7008 and 3001
(`e2e-tests/app-config.yaml`), so they don't clash with a running
`yarn start`.

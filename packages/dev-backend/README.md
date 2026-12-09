# dev-backend

A backend for working on the app's plugins locally and for e2e tests. It runs
the real catalog, permission policy, search and glossary plugins, but signs
in with mock tokens, so you can act as any user below without an identity
provider. **Never deploy it.**

```sh
yarn start   # in this directory; listens on http://localhost:7007
```

Then run `yarn start` in `plugins/glossary` for the glossary dev app, which
lets you pick one of these users.

## Users

`examples/org.yaml` is loaded into the catalog:

| User                 | Groups            | In the glossary                                   |
| -------------------- | ----------------- | ------------------------------------------------- |
| `user:default/admin` | `glossary-admins` | an admin (`glossary.admins` in `app-config.yaml`) |
| `user:default/alice` | `sre`             | owns the SRE terms, so may edit and review them   |
| `user:default/bob`   | none              | may only suggest changes                          |

A user owns what they and their groups own, as with a real sign-in, so the
app's permission policy (`plugins/permission-backend-module-app-policy`)
decides as it would in production.

To call the API as a user, send a mock token:

```sh
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/alice"}' \
  http://localhost:7007/api/glossary/terms
```

Requests without a token are made as `user:default/mock`, who is in no group.

## Example data

On startup the glossary is seeded from `src/seed/glossaryData.ts`: SRE and
platform terms with acronyms, synonyms and related terms, created by the
admin, and three open change requests from Bob (an edit, a new term and a
deletion) for the review inbox. The database is in memory, so each start
begins from the same data.

Search uses the in-memory Lunr engine. Glossary terms are indexed every 10
seconds, so new terms can be searched soon after they are added.

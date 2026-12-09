# glossary-backend

The backend of the Glossary plugin. It stores the organisation's terms
(names, Markdown definitions, acronyms and synonyms, related terms and an
owning user or group), the history of every term, and change requests:
suggestions to create, edit or delete a term that an owner or a glossary
admin reviews.

Terms and their revisions live in the plugin's own database, through the
backend's database service (SQLite locally, Postgres in production). Every
write is recorded as an audit event (`glossary.term-create`,
`glossary.change-request-approve`, ...).

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-glossary-backend'));
```

Install the frontend plugin, `@beverts312/backstage-plugin-glossary`, in the
app, and `@beverts312/backstage-plugin-search-backend-module-glossary` in the
backend to make terms searchable.

## Permissions

The backend registers these permissions, and the `glossary-term` resource
type with an `isTermOwner` rule, so a policy can allow a term permission
only for the term's owners:

| Permission                      | Type                       | Allows                                      |
| ------------------------------- | -------------------------- | ------------------------------------------- |
| `glossary.term.read`            | resource (`glossary-term`) | reading a term, its history and its listing |
| `glossary.term.create`          | basic                      | creating terms without review               |
| `glossary.term.update`          | resource                   | changing a term without review              |
| `glossary.term.delete`          | resource                   | deleting a term without review              |
| `glossary.changeRequest.create` | basic                      | suggesting a change                         |
| `glossary.changeRequest.review` | resource (on the term)     | approving or rejecting a suggestion         |

Approving or rejecting a suggestion for a new term, which has no term yet,
needs `glossary.term.create`. Nobody may review their own suggestion.

Lists are filtered by the policy: a conditional decision for
`glossary.term.read` becomes a database filter, and
`GET /change-requests?reviewable=true` returns only what the caller may
review.

### This app's rules

`plugins/permission-backend-module-app-policy` holds this app's policy.
Everyone may read terms and signed-in users may suggest changes. Owners of a
term may change it, delete it and review suggestions for it. Glossary admins
may do all of that for any term, and may create terms directly or approve new
ones. Admins are the members of the groups listed in config:

```yaml
glossary:
  admins:
    - group:default/glossary-editors
```

## API

All routes are under `/api/glossary`. The spec in `src/schema/openapi.yaml`
is the reference.

| Route                                    | Does                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET /terms`                             | List terms by name; filter with `q`, `letter` and `ownerRef`; page with `limit` and `offset`.       |
| `POST /terms`                            | Create a term.                                                                                      |
| `POST /terms/import`                     | Create and update terms from CSV (`{ csv, dryRun }`); all or nothing. Needs `glossary.term.create`. |
| `GET /terms/{idOrSlug}`                  | Get a term.                                                                                         |
| `PUT /terms/{idOrSlug}`                  | Replace a term. `baseRevisionId` must be its current revision, or it fails with 409.                |
| `DELETE /terms/{idOrSlug}`               | Delete a term.                                                                                      |
| `GET /terms/{idOrSlug}/revisions[/{id}]` | A term's revisions, newest first, or one of them.                                                   |
| `GET /change-requests`                   | List change requests; filter with `status`, `termId`, `authorRef` and `reviewable`.                 |
| `POST /change-requests`                  | Suggest creating, editing or deleting a term.                                                       |
| `GET /change-requests/{id}`              | Get a change request.                                                                               |
| `POST /change-requests/{id}/approve`     | Apply it. Fails with 409 if the term changed since it was suggested.                                |
| `POST /change-requests/{id}/reject`      | Reject it, with a comment for the author.                                                           |
| `POST /change-requests/{id}/withdraw`    | Withdraw it; only its author may.                                                                   |

Names and aliases are unique after normalisation (`Single Sign-On` and
`single sign on` collide); a collision fails with 409 and names the existing
term. A term's slug is made from its name when it is created and does not
change when it is renamed, so links to it keep working.

## OpenAPI spec

After changing `src/schema/openapi.yaml`, run:

```sh
yarn generate
```

This regenerates the typed server router in `src/schema/openapi/generated`
and the client and models in `@beverts312/backstage-plugin-glossary-common`.

## Development

- `yarn start` in this directory runs a minimal backend with this plugin
  alone, with mocked auth that allows everything. It's handy for working on
  the API with curl.
- To work with the frontend, run `yarn start` in `packages/dev-backend`
  instead. It runs the real permission policy, catalog and search, and has
  example terms and users (see its README).

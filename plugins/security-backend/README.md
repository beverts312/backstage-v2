# security-backend

The backend of the Security plugin, which tracks security policies, findings and
CVEs for the applications and infrastructure in the catalog.

It is at its start (see
[the epic](https://github.com/beverts312/backstage-v2/issues/278)). It has the
permissions, an API for the policy library, a copy of the catalog's entities and
a way to match reports to them. It has no findings yet, and no pages.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-security-backend'));
```

It keeps its data in the plugin's database, on PostgreSQL or SQLite.

## Permissions

| Permission                   | Allows                                                    | For        |
| ---------------------------- | --------------------------------------------------------- | ---------- |
| `security.policy.read`       | see policies and frameworks, but not who fails them       | everything |
| `security.policy.manage`     | create, change, import and retire policies and frameworks | everything |
| `security.finding.read`      | see compliance, findings, CVEs and exemptions             | an entity  |
| `security.exemption.request` | request an exemption                                      | an entity  |
| `security.exemption.approve` | approve, reject and revoke exemptions                     | everything |
| `security.report.create`     | report the results of a scan                              | everything |

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in, and findings are a list of what
is weak. In this repository, owners see the findings of their own entities and
nobody else sees any until they are listed. Admins have every permission except
`security.report.create`, and readers see the findings of every entity:

```yaml
security:
  readers:
    - group:default/engineering
  admins:
    - group:default/security
```

For your own policy, the package exports `securityEntityConditions`, with the
rule `isEntityOwner`, and `createSecurityEntityConditionalDecision`.

### Access tokens

Backstage doesn't ask the permission policy about
[access tokens](https://backstage.io/docs/auth/service-to-service-auth) of
scripts and scanners. A token without `accessRestrictions` may do **everything**,
so always limit them. This one can only report results:

```yaml
backend:
  auth:
    externalAccess:
      - type: static
        options:
          token: ${SECURITY_SCANNER_TOKEN}
          subject: my-scanner
        accessRestrictions:
          - plugin: security
            permission: security.report.create
```

If several config files have `externalAccess`, the last one **replaces** the
others, so put all tokens in the same file.

## Policies

A policy says what is required, why, how to fix it, how severe a failure is and
which entities it applies to. The routes are under `/api/security`:

| Route                          | Does                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `GET /policies`                | lists policies, by `q`, `category`, `severity`, `state` and target, without the long texts |
| `POST /policies`               | creates a policy, as a draft                                                               |
| `GET /policies/{id}`           | gets a policy                                                                              |
| `PUT /policies/{id}`           | replaces its content                                                                       |
| `POST /policies/{id}/state`    | enables, disables, retires or brings it back                                               |
| `GET /policies/{id}/revisions` | lists what it was after each change, who made it and why                                   |

`DefaultApiClient` in `@beverts312/backstage-plugin-security-common` has a method
for each.

- **IDs can't be changed.** `aliases` are the IDs that scanners use for the same
  thing. No two policies can share an ID or alias, and case is ignored.
- **`targets`** are the entities it applies to, by `kind` and optionally
  `spec.type` and `spec.vendor`. An entity has to match one of them.
- **Changes need the `baseRevision`** that they are based on. If the policy has
  changed since, the answer is 409 and nothing is saved.
- **Only users can make changes**, not access tokens. Each one is a revision, and
  an [audit event](https://backstage.io/docs/backend-system/core-services/auditor):
  `policy-create`, `policy-update` or `policy-state-change`.

| State      | Meaning                                        | Can change to                    |
| ---------- | ---------------------------------------------- | -------------------------------- |
| `draft`    | not in use yet                                 | `enabled`, `disabled`, `retired` |
| `enabled`  | counts for compliance                          | `disabled`, `retired`            |
| `disabled` | doesn't count for now                          | `enabled`, `retired`             |
| `retired`  | no longer used: no edits, and takes no results | `disabled`                       |

Policies are never deleted, so old results always have one to refer to. A retired
policy keeps its ID and aliases. To give an alias to its successor, remove it
before you retire the policy.

## Catalog entities

Results belong to a catalog entity: a `Component`, `System`, `API` or
`Resource`. The plugin keeps a copy of their refs, their owners, and the
applications they are in:

- A system or component is an **application**. It has its own results, those of
  its parts, and those of the resources that it and its parts directly depend
  on. Other components that it depends on are applications of their own.
- A change in the catalog, such as a new owner, counts from the next refresh.
- If the catalog can't be read, nothing changes.
- An entity that is gone from the catalog is hidden, with its results. They come
  back if it does, and are deleted after 30 days if it doesn't.

These are the defaults:

```yaml
security:
  catalog:
    schedule:
      frequency: { minutes: 30 }
      timeout: { minutes: 10 }
      initialDelay: { minutes: 1 }
    deleteRemovedAfter: { days: 30 }
```

### Matching reports to entities

A report says what it is about in one of these ways:

| Target       | Matches                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `entityRef`  | the entity with that ref                                                                                                 |
| `externalId` | the resource with that `spec.externalId`, such as an ARN, in the same case                                               |
| `githubRepo` | the component with that `github.com/project-slug`, or if there is none, any other entity with it, such as the repo's own |

- It has to match exactly one entity. If none does, add it to the catalog.
- If several do, as with a monorepo, use `entityRef`. The error names those that
  the caller may see in the catalog. The backend's log has all of them.
- The catalog can't search for an `externalId` of more than 200 characters. Use
  `entityRef` for those.

## Development

`packages/dev-backend` has this plugin with mock users: the admin is in
`security-admins`, Alice owns some entities through `sre`, and Bob has no access.

After changing `src/schema/openapi.yaml`, run `yarn generate`.

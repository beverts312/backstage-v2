# security-backend

The backend of the Security plugin, which tracks security policies, findings and
CVEs for the applications and infrastructure in the catalog.

It has the policy library with frameworks, takes the reports of scanners and CI
jobs, decides whether entities and applications are compliant, and keeps
exemptions. It doesn't scan anything itself.
[`security`](../security/README.md) has the pages, and a guide to
[your first finding](../security/README.md#your-first-finding).

## Installation

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-security-backend
```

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

**Put all tokens in the same config file.** Backstage doesn't merge lists: if
several files have `externalAccess`, the last one replaces the others, and their
tokens stop working. In this repository, `app-config.temporal.yaml` has the token
of the Temporal worker. If you load that file, add the scanner's token to the
list there, and don't put one in `app-config.yaml` or
`local/app-config.local.yaml`.

A few things to know:

- **Make a long random token** for each scanner, and keep it as a secret:

  ```bash
  node -p 'require("crypto").randomBytes(24).toString("base64")'
  ```

- **The `subject` is the source of the results**, so give each scanner its own,
  without spaces. After a new token with the same subject, it goes on where it was. A new subject is
  a new source: the findings of the old one stay open until it reports again.
- **It can't read anything**, but it can report about every entity. Whoever has it
  can resolve the findings of its own source, and add false ones.
- **To replace one**, change it in the config and restart the backend.

## Policies

A policy says what is required, why, how to fix it, how severe a failure is and
which entities it applies to. The routes are under `/api/security`:

| Route                          | Does                                                                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /policies`                | lists policies, by `q`, `category`, `severity`, `state` and target, without the long texts. `withDescription=true` adds the descriptions |
| `POST /policies`               | creates a policy, as a draft                                                                                                             |
| `POST /policies/import`        | creates and updates many from a file, see [below](#importing-policies-and-frameworks)                                                    |
| `GET /policy-categories`       | lists the categories that policies have                                                                                                  |
| `GET /policies/{id}`           | gets a policy                                                                                                                            |
| `PUT /policies/{id}`           | replaces its content                                                                                                                     |
| `POST /policies/{id}/state`    | enables, disables, retires or brings it back                                                                                             |
| `GET /policies/{id}/revisions` | lists what it was after each change, who made it and why                                                                                 |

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
  `policy-create`, `policy-update` or `policy-state-change`. An import is one
  `policy-import` event, with how many policies it changed.

| State      | Meaning                                        | Can change to                    |
| ---------- | ---------------------------------------------- | -------------------------------- |
| `draft`    | not in use yet                                 | `enabled`, `disabled`, `retired` |
| `enabled`  | counts for compliance                          | `disabled`, `retired`            |
| `disabled` | doesn't count for now                          | `enabled`, `retired`             |
| `retired`  | no longer used: no edits, and takes no results | `disabled`                       |

Policies are never deleted, so old results always have one to refer to. A retired
policy keeps its ID and aliases. To give an alias to its successor, remove it
before you retire the policy.

### Importing policies and frameworks

Admins import a JSON or YAML file on `/security/policies` or
`/security/frameworks`, or with
`POST /policies/import`. It looks like this:

```yaml
version: 1
policies:
  - id: ACME_DB_01
    name: Databases are backed up
    category: Resilience
    severity: critical # or high, medium, low
    description: | # Markdown
      Every database has backups that are kept for **at least 7 days**.
    remediation: Turn on automatic backups. # Markdown, optional
    targets:
      - { kind: Resource, type: database, vendor: aws } # type and vendor: optional
    aliases: [scanner/db-backups] # optional
    state: enabled # optional
frameworks: # optional, as is policies if there are frameworks
  - id: ACME_BASELINE
    name: Acme baseline
    version: '2' # optional
    description: What we ask of every team. # Markdown, optional
    controls:
      - id: A-1.1
        name: Data can be restored
        description: Tested once a year. # Markdown, optional
        policies: [ACME_DB_01] # optional: IDs or aliases
```

- **All or nothing.** If any policy has a problem, nothing is saved, and the
  answer names every problem. There are no defaults for a missing or unknown
  severity, and unknown fields are refused.
- **IDs decide** whether a policy is created or updated. Policies that aren't in
  the file stay as they are, so retire those that you no longer need.
- **Importing the same file again changes nothing.**
- **Edits are not lost.** A policy is a conflict if the file would undo a change
  that was made since the last import. The same goes for a policy that was never
  imported and is different. Nothing is saved until you decide for each one
  whether to keep or overwrite it.
- **`state`** is that of a new policy, `draft` if it's left out. For policies that
  exist, it changes the state only if it's in the file and isn't `draft`.
- **Retired policies are skipped.** Bring one back first to update it.
- **Frameworks work the same way.** Their policies can be in the same file or exist
  already, and one that doesn't is a problem. A framework in the file replaces all
  controls of the one with its ID. For conflicts each control counts by itself, so
  the file can change one control after someone edited another.
- **Limits:** 5,000 policies, 100 frameworks and 20 MB in one file.

The body of the request has the text of the file in `bundle`:

| Field                                   | Is                                                                                                  |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `bundle`                                | the JSON or YAML                                                                                    |
| `dryRun`                                | `true` to only see what it would do                                                                 |
| `keep`                                  | IDs of policies to leave as they are                                                                |
| `overwrite`                             | `{ id, revision }` of policies whose edits may be undone. If one was edited since, it's asked again |
| `keepFrameworks`, `overwriteFrameworks` | the same for frameworks                                                                             |
| `comment`                               | why, for the history of each policy                                                                 |

Problems and conflicts are answered with status 200 and `applied: false`. The
answer lists what happens to each policy, and in `frameworks` to each framework, with
what changes.

## Frameworks

A framework has controls, and each control the policies that support it. The routes
are under `/api/security`:

| Route                                   | Does                                                  |
| --------------------------------------- | ----------------------------------------------------- |
| `GET /frameworks`                       | lists all frameworks, without their controls          |
| `POST /frameworks`                      | creates a framework                                   |
| `GET /frameworks/{id}`                  | gets a framework with its controls and their policies |
| `PUT /frameworks/{id}`                  | replaces its content, with all controls               |
| `DELETE /frameworks/{id}?baseRevision=` | deletes it. The policies stay                         |
| `GET /frameworks/{id}/posture`          | gets the status of each control, and counts by policy |
| `GET /framework-postures`               | counts the controls of every framework by status      |
| `GET /policies/{id}/controls`           | lists the controls that a policy supports             |

Reading a framework needs `security.policy.read`, and changing one
`security.policy.manage`. The two posture routes also need `security.finding.read`,
and only count entities that the caller may see.

The first of these that is true is the status of a control:

| Status           | When                                                 |
| ---------------- | ---------------------------------------------------- |
| `not-covered`    | it has no enabled policy                             |
| `failing`        | any of them fails on an entity, without an exemption |
| `not-applicable` | they apply to no entity                              |
| `not-evaluated`  | there are no results                                 |
| `incomplete`     | some results are missing, stale or have an error     |
| `passing`        | everything passes or is exempt                       |

Frameworks have a `baseRevision` as policies do, but no history: only the audit
events `framework-create`, `framework-update` and `framework-delete`. A framework
has at most 2,000 controls.

## Reports

A scanner or CI job reports what it found about one entity. `$TOKEN` is an
[access token](#access-tokens) with `security.report.create`:

```bash
curl https://backstage.example.com/api/security/reports \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{
    "target": { "githubRepo": "acme/payments-api" },
    "scope": "deps",
    "status": "succeeded",
    "completedAt": "2027-01-15T10:00:00Z",
    "commit": "4f6926e",
    "policies": [
      { "id": "ACME_DB_01", "result": "fail", "message": "Backups are off" }
    ],
    "vulnerabilities": [
      { "id": "CVE-2026-0001", "aliases": ["GHSA-aaaa-bbbb-cccc"],
        "severity": "high", "cvss": 7.5, "package": "openssl",
        "installed": "3.0.1", "fixed": "3.0.2" }
    ]
  }'
```

```json
{
  "reportId": "0b0f8a52-6a0e-4d4f-a7e2-6f3d5e0c8f11",
  "entityRef": "component:default/payments-api",
  "source": "my-scanner",
  "outcome": "recorded",
  "findings": { "opened": 1, "reopened": 0, "resolved": 0, "unchanged": 0 },
  "notRecorded": [{ "id": "ACME_DB_01", "reason": "unknown-policy" }]
}
```

- **The source is the `subject` of the token**, so give each scanner its own.
- **A succeeded report is the full result** for its source, entity and `scope`.
  Findings that it leaves out are resolved, and so are all of them if it leaves
  out `policies` or `vulnerabilities`. Use another `scope` for a scan that covers
  something else. Scopes and sources don't affect each other.
- **A failed report** has an `error` and no results, and resolves nothing.
- **Only newer reports count**, by `completedAt`. The `outcome` of another is
  `repeated` or `outdated`, and it changes nothing.
- **`notRecorded`** has the policies that don't exist or are retired. Everything
  else in the report is still recorded.
- A policy with the result `error` couldn't be checked, so its findings stay.
- A report has at most 10,000 policy results, 10,000 vulnerabilities and 10 MB.

A finding is the same one as in the last report if it has the same policy and
`subject`, or the same vulnerability, `package` and `subject`. The `subject` is a
part of the entity, such as a file, port or key. **Leave out what changes between
scans**, such as line numbers, and put that in the `message`.

A vulnerability with a CVE and a GHSA ID is one vulnerability, once any report has
one as the alias of the other.

### From GitHub Actions

This workflow reports the known vulnerabilities of a repository's npm packages, on
each push and once a day. It needs a `catalog-info.yaml` with
`github.com/project-slug`, and a Backstage that GitHub's runners can reach. Save the
token as the secret `SECURITY_SCANNER_TOKEN`, and the URL as the variable
`BACKSTAGE_URL`:

```yaml
# .github/workflows/report-vulnerabilities.yml
name: Report vulnerabilities

on:
  push:
    branches: [main]
  schedule:
    - cron: '23 4 * * *'

permissions:
  contents: read

jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      # Fails if it finds something, so the next step looks at the output instead.
      - name: Scan
        run: npm audit --json > audit.json || true

      - name: Make the report
        run: |
          jq --arg repo "$GITHUB_REPOSITORY" --arg commit "$GITHUB_SHA" '
            {
              target: { githubRepo: $repo },
              scope: "npm",
              commit: $commit,
              completedAt: (now | todate)
            } +
            if .vulnerabilities then {
              status: "succeeded",
              vulnerabilities: [
                .vulnerabilities[].via[] | objects | {
                  id: (.url | split("/") | last),
                  severity: ({ moderate: "medium", info: "low" }[.severity] // .severity),
                  summary: .title,
                  links: [.url],
                  package: .name
                }
              ] | unique
            } else {
              status: "failed",
              error: (.error.summary // .message // "npm audit failed")
            } end
          ' audit.json > report.json

      - name: Send it
        env:
          BACKSTAGE_URL: ${{ vars.BACKSTAGE_URL }}
          TOKEN: ${{ secrets.SECURITY_SCANNER_TOKEN }}
        run: |
          curl --fail-with-body --retry 3 "$BACKSTAGE_URL/api/security/reports" \
            -H "Authorization: Bearer $TOKEN" \
            -H 'Content-Type: application/json' \
            --data-binary @report.json
```

- **Report a scan that failed as `failed`.** With an empty list, everything that was
  found before would be resolved.
- **Report the default branch only.** Otherwise the findings change with every
  branch.
- **In a monorepo** with several components, use a `target` with an `entityRef` and
  a report for each.
- Policies work the same way, with `policies` in the report: for example
  `{ "id": "ACME_REPO_01", "result": "pass" }` after a step that checks it.
- Pull requests from forks don't get the secret, so don't report from them.

### Old results

Old reports and resolved findings are deleted once a day. These are the defaults:

```yaml
security:
  retention:
    reports: { days: 90 }
    resolvedFindings: { days: 365 }
```

## Compliance

These routes need `security.finding.read`, and only use what the caller may see:

| Route                                                 | Has                                                                                                                                                              |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /entities/{kind}/{namespace}/{name}/posture`     | the status of each policy on an entity, by source and scope, and its last scans                                                                                  |
| `GET /applications/{kind}/{namespace}/{name}/posture` | a system or component, added up with its [parts and resources](#catalog-entities), and each of those                                                             |
| `GET /findings`                                       | findings, by state, whether they are [exempt](#exemptions), type, severity, policy, vulnerability, entity, application, owner, kind, `spec.type` and first found |
| `GET /vulnerabilities`                                | each open vulnerability once, worst first, by text, severity, owner and whether it is exempt wherever it was found                                               |
| `GET /vulnerabilities/{id}`                           | one by any of its IDs, with what each source says about its severity and the applications that it affects                                                        |
| `GET /entities`                                       | how each entity does, worst first, by compliance, kind, `spec.type` and owner. Systems and components are added up as above                                      |
| `GET /overview`                                       | how many entities are compliant, and how many findings and vulnerabilities are open                                                                              |

Only policies that are `enabled` and whose targets match the entity count, here
and in the findings. A policy can have results from several sources and scopes.
**The worst one is its status:**

| Status          | When                                                                  |
| --------------- | --------------------------------------------------------------------- |
| `fail`          | one failed, however long ago, or failed and couldn't be checked since |
| `exempt`        | the same, but there is an [exemption](#exemptions) now                |
| `error`         | one couldn't be checked                                               |
| `stale`         | one passed, but more than 30 days ago                                 |
| `pass`          | all passed                                                            |
| `not-evaluated` | there are no results                                                  |

An entity or application is:

- **`non-compliant`** if any policy fails without an exemption;
- **`incomplete`** if none is known to fail, but some have an error, are stale or
  weren't evaluated;
- **`compliant`** if every policy passes or is exempt;
- **`not-applicable`** if no policy applies.

There is no score, so one failure is never averaged out. Vulnerabilities are
counted beside this and don't change it. One that several sources found counts
once, with the worst severity that any gives it where it isn't exempt. Those that are exempt are counted apart, in
`exemptVulnerabilities`. One that is exempt on one part of an application, but not
on another, isn't exempt for the application.

- **A resource that parts of an application share counts once.**
- **Someone who may not see all parts** of an application gets
  `hasHiddenParts`, and nothing about those parts. Without a failure in what they
  see, the application is `incomplete` for them, not `compliant`.
- **A failure stays until its own source and scope report again.** If you stop
  using a scope, send a last succeeded report for it without results.

To change when results are stale:

```yaml
security:
  staleAfter: { days: 14 }
```

## Exemptions

An exemption accepts that an entity fails a policy, or has a vulnerability, for a
while:

| Route                             | Does                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET /exemptions`                 | lists them, by state, entity, application, policy, vulnerability and end. Needs `security.finding.read`     |
| `POST /exemptions`                | requests one. Needs `security.exemption.request` and `security.finding.read` for the entity                 |
| `POST /exemptions/{id}/decisions` | approves, rejects or revokes one. Needs `security.exemption.approve`, and to see the findings of the entity |

```json
{
  "entityRef": "resource:default/orders-db",
  "policyId": "ACME_DB_01",
  "reason": "to-be-decommissioned",
  "comment": "Replaced by the new cluster in March",
  "endsAt": "2027-03-31T22:00:00Z"
}
```

- It is for one entity, and either a policy that applies to it (`policyId`) or a
  vulnerability that was found in it (`vulnerabilityId`). It covers all findings of
  that policy or vulnerability there, but not on the entity's parts.
- The reason is `accepted-risk`, `to-be-decommissioned`, `proof-of-concept`,
  `false-positive` or `other`.
- **It counts only once it is approved, and only between `startsAt` and
  `endsAt`.** That is worked out from the time of each request, so it doesn't
  depend on a scheduled task.
- **Every one ends**, by default after a year at most. To go on, request another
  one with a later `startsAt`. Only one request for the same thing can wait at a
  time.
- **Failures stay visible**: a policy is `exempt` rather than `pass`, and findings
  have `exemptUntil`.
- Every step needs a `comment`, and is an audit event with it and who did it:
  `exemption-request`, `exemption-approve`, `exemption-reject` or
  `exemption-revoke`. Admins may approve their own requests, as there may be only
  one of them. `isOwnRequest` in the event says so.
- They are kept, also after they end, until the entity is deleted.

| State       | Meaning                                             | Can be             |
| ----------- | --------------------------------------------------- | ------------------ |
| `requested` | waits for a decision                                | approved, rejected |
| `scheduled` | approved, but hasn't started                        | revoked            |
| `active`    | counts                                              | revoked            |
| `ended`     | is past its end, also if nobody decided before that |                    |
| `rejected`  | never counted                                       |                    |
| `revoked`   | an admin ended it                                   |                    |

To allow only shorter ones:

```yaml
security:
  exemptions:
    maxDuration: { days: 90 }
```

This doesn't change those that were requested before.

## Catalog entities

Results belong to a catalog entity: a `Component`, `System`, `API` or
`Resource`. The plugin keeps a copy of their refs, types, vendors and owners, and
the applications they are in:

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
`security-admins`, Alice owns some entities through `sre`, and Bob has no access. To
send it a report, use `mock-service-token` as the access token, or run
[`yarn security:report`](../../packages/dev-backend/README.md#security) there.

After changing `src/schema/openapi.yaml`, run `yarn generate`.

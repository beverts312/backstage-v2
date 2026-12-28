# security-backend

The backend of the Security plugin, which tracks security policies, findings and
CVEs for the applications and infrastructure in the catalog.

It is at its start (see
[the epic](https://github.com/beverts312/backstage-v2/issues/278)). It has the
permissions and the first database tables, but no routes except `GET /health`.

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

## Development

`packages/dev-backend` has this plugin with mock users: the admin is in
`security-admins`, Alice owns some entities through `sre`, and Bob has no access.

After changing `src/schema/openapi.yaml`, run `yarn generate`.

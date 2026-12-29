# search-backend-module-security

Indexes the policies of the [Security plugin](../security/README.md) for Backstage
search, as documents of type `security-policy`.

**Findings, CVEs and exemptions are never indexed.** They are a list of what is
weak, and who may see one depends on its entity. Look for those at
`/security/findings` and `/security/vulnerabilities`.

Each document has:

- `title`: the policy's name with its ID, such as
  `Databases are backed up (ACME_DB_01)`;
- `text`: its ID, the IDs that scanners use for it, its category, and its
  description as plain text;
- `location`: `/security/policies/:id`;
- `name`, `policyId`, `category`, `severity`, `state` and `summary` (the start of
  the description), for the search result item of the Security plugin.

Retired policies are left out. Users need `security.policy.read` to find the
others, which in this repository is everyone who is signed in.

## Installation

Install [`security-backend`](../security-backend/README.md) first, then:

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-search-backend-module-security
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-search-backend-module-security'),
);
```

The [frontend plugin](../security/README.md) adds the search result item and the
result type "Security policies" to the search page.

## Configuration

Policies are indexed every 10 minutes, so a new one can be found after that. To
change it:

```yaml
search:
  collators:
    security:
      schedule:
        frequency: { minutes: 30 }
        timeout: { minutes: 15 }
        initialDelay: { seconds: 3 }
```

## Development

`packages/dev-backend` runs this collator every 10 seconds, with example policies
and the real permission policy. Use it with `yarn start` in `plugins/security` to
try the search page.

Run `yarn start` in this directory for a small backend with only the security and
search plugins, with mocked auth and permissions.

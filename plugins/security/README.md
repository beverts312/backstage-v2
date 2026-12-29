# @beverts312/backstage-plugin-security

Shows how the components, systems and resources of your catalog do on your
security policies, and which CVEs they have: all together at `/security`, and on
their entity pages. Built on the new frontend system. It is the frontend of
[`security-backend`](../security-backend/README.md), which has the policies and
takes the reports of scanners.

![The overview](docs/overview.png)

## Installation

You need a Backstage app on the new frontend and backend systems, with something
in its catalog:

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-security-backend
yarn --cwd packages/app add @beverts312/backstage-plugin-security
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-security-backend'));
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
automatically. [Your first finding](#your-first-finding) shows that it works.

To find policies in Backstage's search, also install
[`search-backend-module-security`](../search-backend-module-security/README.md).

## Your first finding

This reports a made-up CVE of one component, shows it on the component's page and
removes it again. It takes a few minutes.

### 1. Decide who may see findings

Findings are a list of what is weak. Backstage's default permission policy shows
them to **everyone who is signed in**, so
[decide who may see them](../security-backend/README.md#permissions) before you
report real ones. In this repository, add yourself to a group in `security.admins`.

### 2. Make a token

A scanner reports with an access token. Make one, and keep it as a secret:

```bash
export SECURITY_SCANNER_TOKEN=$(node -p 'require("crypto").randomBytes(24).toString("base64")')
echo "$SECURITY_SCANNER_TOKEN"
```

Add it to your `app-config.yaml`, limited to sending reports:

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

**If you have an `externalAccess` list already, add the token to it**, also if that
list is in another config file. Lists aren't merged: the one in the last file
[replaces the others](../security-backend/README.md#access-tokens).

Then start Backstage in the same terminal, where `SECURITY_SCANNER_TOKEN` is set.

### 3. Send a report

In another terminal, set `SECURITY_SCANNER_TOKEN` to the same token. Set
`ENTITY` to a component, system or resource of your catalog:

```bash
export BACKSTAGE_URL=http://localhost:7007
export ENTITY=component:default/example-website

curl "$BACKSTAGE_URL/api/security/reports" \
  -H "Authorization: Bearer $SECURITY_SCANNER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{
    "target": { "entityRef": "'"$ENTITY"'" },
    "scope": "test",
    "status": "succeeded",
    "completedAt": "'"$(date -u +%Y-%m-%dT%H:%M:%SZ)"'",
    "vulnerabilities": [
      { "id": "CVE-1900-0001", "severity": "high", "summary": "Not a real one",
        "package": "made-up", "installed": "1.0.0", "fixed": "1.0.1" }
    ]
  }'
```

In the answer, `outcome` is `recorded` and `findings.opened` is 1. If not:

| Answer | Why                                                                                                         |
| ------ | ----------------------------------------------------------------------------------------------------------- |
| 400    | something is wrong in the report, or the entity is of another kind. The message says what                   |
| 401    | the backend has another token or none. A later config file may have replaced the list                       |
| 403    | `accessRestrictions` has another plugin or permission                                                       |
| 404    | the entity isn't in the catalog. Just after a start, it may not be there yet: try again after half a minute |

### 4. See it

Open the entity in Backstage. It has a **Security** tab with the CVE, and
`/security` counts it. No tab? Then you may not see its findings, see step 1. An
entity gets the tab once something is reported about it or a policy applies to it,
so reload a page that was open before.

### 5. Resolve it

Send the report again with `"vulnerabilities": []`. A report is everything that
the scanner found, so the CVE is resolved.

If your backend keeps its database in memory, as new apps do, a restart also
removes all reports.

### Next

- **Add a policy** as an admin at `/security/policies`, or
  [import many from a file](../security-backend/README.md#importing-policies-and-frameworks).
  Once it is enabled, scanners can report whether entities pass it.
- **Report from CI**, for example the known vulnerabilities of your packages
  [from GitHub Actions](../security-backend/README.md#from-github-actions).
- **See [the rules](../security-backend/README.md#compliance)** for when an entity
  is compliant.

## What it adds

| Extension                                                                | Shows                                                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `page:security`                                                          | the overview, findings, CVEs, entities, policies, frameworks and exemptions, at `/security`. Also a sidebar item         |
| `entity-card:security/posture`                                           | whether the entity is compliant, with failing policies and CVEs by severity                                              |
| `search-result-list-item:security`, `search-filter-result-type:security` | policies in search results, and a filter for them, with [the search module](../search-backend-module-security/README.md) |
| `entity-content:security`                                                | a tab with each policy, open findings, CVEs, exemptions, and scans that failed. A policy opens with how to fix it        |

For systems and components, both count their parts and the resources that those
depend on, and the tab has the results of each part.

![The Security tab of a system](docs/tab.png)

![The card on the overview](docs/card.png)

### Overview, findings, CVEs and entities

`/security` has what needs attention: how many entities are compliant, the open
findings and CVEs by severity, the worst systems, components and resources, and the oldest
findings. Each number opens the list that it counts:

- `/security/findings` has open failures and CVEs. Its filters are the type,
  severity, policy, owner, kind and `spec.type` of the entity, how long ago it was
  first seen, and whether it is exempt.
- `/security/vulnerabilities` has each open CVE once, worst first. See
  [below](#cves).
- `/security/entities` has how each entity does, worst first. Its filters are the
  compliance, kind, `spec.type` and owner. A system or component counts with its
  parts, but the filters are about the entity itself.

The filters are in the URL, so a list can be bookmarked and shared. Everyone only
sees the entities whose findings they may see, and the numbers only count those.
So owners have the same pages, about what they own.

![The findings](docs/findings.png)

### CVEs

`/security/vulnerabilities` has a row for each open CVE, with its severity, how
many entities have it and whether there is a fix. A CVE and its GHSA ID are one
row, once any report has one as the alias of the other. Search for an ID, a package
or a word of the summary, or filter by severity, owner and exemption.

**"Where are we affected by this CVE?"** is on its page, which every CVE ID links
to: the systems and components that have it, by themselves or through their parts
and resources, and the packages with their versions. `/security/vulnerabilities/{id}`
works with any of its IDs.

- **If scanners disagree on the severity, the highest counts.** The page has what
  each of them says.
- **Where a CVE is exempt, it doesn't count for the severity.** If it is exempt
  everywhere, it only counts as exempt, and its severity is the highest of all.
- **The fix is "For some packages"** if it was found in several, and no scanner
  knows a version that fixes one of them.

Like the numbers, all of this is only about the entities whose findings you may
see. A CVE that only others have is "not open", the same as one that nobody has.

![The page of a CVE](docs/cve.png)

### Policies

`/security/policies` lists every policy, with a search and filters that are kept in
the URL. The page of a policy has what it requires, how to fix it, where it fails
and its history: who changed what, when and why, and how it was then. "Where it
fails" only has the entities whose findings the user may see, and only while the
policy is enabled.

![The page of a policy](docs/policy.png)

Users with `security.policy.manage` can add, edit, enable, disable and retire
policies there. If someone else changed the policy in the meantime, nothing is
saved, and what you typed stays in the form.

### Frameworks

`/security/frameworks` has compliance frameworks such as SOC 2 or CIS, or your own.
Each has controls, and each control has the policies that support it. The page of a
framework shows how every control does, and the page of a policy which controls it
supports.

| Status            | The enabled policies of the control                   |
| ----------------- | ----------------------------------------------------- |
| Failing           | at least one fails somewhere, without an exemption    |
| Not fully checked | some results are missing, out of date or had an error |
| Not evaluated     | have no results at all                                |
| Not covered       | there are none                                        |
| Nothing to check  | apply to no entity that you may see                   |
| Passing           | pass or are exempt everywhere                         |

**This is not an audit result**, and the pages say so. A passing control only means
that the policies you chose for it pass. As elsewhere, only entities whose findings
the user may see count.

![The page of a framework](docs/framework.png)

Users with `security.policy.manage` can add, edit, import and delete frameworks. No
framework comes with the plugin, as the texts of some are copyrighted: write the
names of controls in your own words, or check that you may copy them.

### Importing policies and frameworks

Users with `security.policy.manage` have an Import button on `/security/policies`
and `/security/frameworks`.
It takes a JSON or YAML file in
[this format](../security-backend/README.md#importing-policies-and-frameworks), and shows what
would change before it saves anything. If something was edited since the last
import, and the file would undo that, you choose whether to keep or overwrite it.

![The import dialog, asking about an edited policy](docs/import.png)

### Exemptions

If a failure or CVE is acceptable for a while, users with
`security.exemption.request` for the entity can request an exemption on its
Security tab: from a policy that fails, or beside a finding or CVE. It needs a
reason, an explanation and a last day.

Users with `security.exemption.approve` approve, reject or revoke it, on that tab
or on `/security/exemptions`, and say why. That page has every exemption that the
user may see. It can be limited to those that wait for a decision, and to those
that end within 30 days.

![The exemptions page](docs/exemptions.png)

An exemption covers the policy or CVE on one entity, not on its parts. It starts
and ends by itself, and the failure stays on the page as "Exempt" meanwhile. See
[the rules](../security-backend/README.md#exemptions).

### What isn't a pass

A policy only passes if a scan said so, not too long ago:

| Status        | Means                                                |
| ------------- | ---------------------------------------------------- |
| Fails         | a scan found something wrong                         |
| Check failed  | a scan ran, but couldn't check this policy           |
| Out of date   | it passed, but longer ago than `security.staleAfter` |
| Not evaluated | no scan has a result for it                          |
| Exempt        | it fails, and that was accepted                      |
| Passes        | everything that checked it says so                   |

An entity with any of the second to fourth, and no failures, is "Not fully
checked" rather than compliant. So is an application with parts that the user may
not see: the tab says that there are some, but not which. Without a scan that
succeeded, CVEs are "Not scanned" rather than none.

### Who sees it

Every signed-in user can see the policies. The results of an entity
are only for users with `security.finding.read` for it. For others there is no
tab and no card, and the same goes for entities that no policy applies to and
that nothing was reported about.
[The permission policy](../security-backend/README.md#permissions) decides who
that is.

The page asks the backend before it shows its tabs, so that takes one short
request longer. It doesn't wait for more than 3 seconds. After that the tab is
there for everyone, and says that there is nothing to show if that turns out to be
so.

If you set a `filter` for one of the extensions in `app-config.yaml`, it replaces
all this: the tab is then on every entity that the filter matches. It still
doesn't show anything that the user may not see.

## Development

Run `yarn start` in `packages/dev-backend` and in this directory, and open
[a system](http://localhost:3000/catalog/default/system/payments/security). You
can sign in as a user who sees everything, one who sees their own entities, or one
who sees nothing. See
[the example data](../../packages/dev-backend/README.md#security).

The end-to-end test reports a CVE, exempts it and resolves it in a browser:

```bash
# From the root directory
E2E_ONLY=security CI=1 yarn test:e2e --project=@beverts312/backstage-plugin-security
```

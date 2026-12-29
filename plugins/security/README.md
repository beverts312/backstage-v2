# @beverts312/backstage-plugin-security

Shows how the components, systems and resources of your catalog do on your
security policies, and which CVEs they have: all together at `/security`, and on
their entity pages. Built on the new frontend system. It is the frontend of
[`security-backend`](../security-backend/README.md), which has the policies and
takes the reports of scanners.

![The overview](docs/overview.png)

## Installation

Install [the backend](../security-backend/README.md#installation) first, then:

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-security
```

Apps that use package discovery (`app.packages: all`) pick it up automatically.

## What it adds

| Extension                      | Shows                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `page:security`                | the overview, findings, CVEs, entities, policies and exemptions, at `/security`. Also a sidebar item              |
| `entity-card:security/posture` | whether the entity is compliant, with failing policies and CVEs by severity                                       |
| `entity-content:security`      | a tab with each policy, open findings, CVEs, exemptions, and scans that failed. A policy opens with how to fix it |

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

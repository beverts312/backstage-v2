# @beverts312/backstage-plugin-security

Shows on the entity pages of components, systems and resources how they do on
your security policies, and which CVEs they have. Built on the new frontend
system. It is the frontend of
[`security-backend`](../security-backend/README.md), which has the policies and
takes the reports of scanners.

![The Security tab of a system](docs/tab.png)

It is at its start (see
[the epic](https://github.com/beverts312/backstage-v2/issues/278)). Admins can
import and edit policies, and owners can request exemptions, but there is no page
yet with all findings at once.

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
| `page:security`                | the policies and exemptions, at `/security`. Also a sidebar item                                                  |
| `entity-card:security/posture` | whether the entity is compliant, with failing policies and CVEs by severity                                       |
| `entity-content:security`      | a tab with each policy, open findings, CVEs, exemptions, and scans that failed. A policy opens with how to fix it |

For systems and components, both count their parts and the resources that those
depend on, and the tab has the results of each part.

![The card on the overview](docs/card.png)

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

### Importing policies

Users with `security.policy.manage` have an Import button on `/security/policies`.
It takes a JSON or YAML file in
[this format](../security-backend/README.md#importing-policies), and shows what
would change before it saves anything. If a policy was edited since the last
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

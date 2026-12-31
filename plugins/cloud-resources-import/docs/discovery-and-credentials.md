# Decision: how resources are discovered, and with which credentials

Status: accepted, 2026-12-30. Part of
[#165](https://github.com/beverts312/backstage-v2/issues/165), and closes the
spike in [#155](https://github.com/beverts312/backstage-v2/issues/155). The
providers were built before this was written down, so it describes what they do.

## Decisions

1. **AWS: list each service with its own SDK client**, in every account and
   region. Not Resource Explorer, and not AWS Config.
2. **AWS accounts: walk the organization, and assume a role in each account.**
   Sessions are limited to read-only actions, whatever the role allows.
3. **Google: Cloud Asset Inventory** for everything, with one read-only role.
4. **Cloudflare: its REST API**, with a read-only account token.
5. **In CI: OIDC** for AWS and Google, so no cloud keys are stored. Cloudflare
   has a token in a secret.

## AWS discovery

|                           | SDK call per service (chosen)                      | Resource Explorer                                                                              | AWS Config aggregator                                                                         |
| ------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Setup                     | A role in each account                             | Basic search is on by default. Searching across accounts needs trusted access and a deployment | A recorder for each account and region to cover, and an aggregator                            |
| Detail                    | Everything the service returns                     | ARN, type, region, owner. More only through other services                                     | The recorded configuration                                                                    |
| Fits the reference fields | Yes                                                | No: a second call per resource would be needed anyway                                          | Mostly                                                                                        |
| Limits                    | Each service's own rate limits                     | A search returns [only the first 1,000 results][search]                                        | Only types that are recorded, and only as fresh as the recorder                               |
| Cost                      | No separate charge for the list and describe calls | Free                                                                                           | [$0.003 per configuration item][config-price] (continuous, us-east-1). The aggregator is free |

Resource Explorer finds resources but doesn't describe them. Fields such as a
database's engine, a function's triggers or a queue's dead letter queue would
still take a call to each service, so it saves little. AWS Config could work,
but anyone who wants to import would first have to turn on, and pay for, a
recorder in every account and region.

What this costs us:

- Every new type needs its own code, client package and IAM actions.
- There are many calls. Accounts and regions are scanned 12 at a time, clients
  share connections, and throttled calls are tried up to 8 times. A scope that
  still fails is reported, and nothing of AWS is deleted in that run.

Look at this again if a run gets too slow or is throttled in practice.

## AWS credentials

The importer starts in one account, the hub: the management account, or a
delegated administrator for AWS Organizations. It lists the organization there
and assumes the source's `role` in every other active account.

**The importer's role in the other accounts** needs `READ_ONLY_POLICY`, which
[session.ts](../../cloud-resources-import-aws/src/session.ts) exports. That is
the only copy, so it can't fall behind the code. The provider also passes it as
the session policy, so even the default `OrganizationAccountAccessRole`, an
administrator, can only read. AWS allows 2,048 characters for a session policy,
and a test keeps it below that. Let only the hub role assume it:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::<hub account>:role/cloud-resources-import-hub"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

**The hub role** needs `READ_ONLY_POLICY` for its own account, because the
provider can't limit the credentials it starts with, and this:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["organizations:Describe*", "organizations:List*"],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": "arn:aws:iam::*:role/<the source's role>"
    }
  ]
}
```

**GitHub Actions** gets the hub role through
[OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).
Add the provider `https://token.actions.githubusercontent.com` with the audience
`sts.amazonaws.com` to the hub account, and trust one branch of one repo:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<hub account>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:<owner>/<repo>:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

Repos created after July 15, 2026 have ids in the subject:
`repo:<owner>@<owner id>/<repo>@<repo id>:ref:refs/heads/main`.

## Google

Cloud Asset Inventory lists every type in one API, for an organization, folder
or project. The provider calls `assets.list`, not the search API.

These roles are all it needs:

| Role                                       | On                                                   |
| ------------------------------------------ | ---------------------------------------------------- |
| `roles/cloudasset.viewer`                  | Each scope                                           |
| `roles/resourcemanager.organizationViewer` | The organization, only if the source has no `scopes` |

The project of the credentials needs `cloudasset.googleapis.com` turned on. For
GitHub Actions, use Workload Identity Federation with a condition on the repo.

Checked against
[Google's list of asset types](https://docs.cloud.google.com/asset-inventory/docs/asset-types)
on 2026-12-30. All types the provider maps are on it, including Cloud Run,
certificates, routers (which hold Cloud NAT), forwarding rules (which hold
Private Service Connect endpoints), BigQuery datasets and Filestore, **except**:

| Asset type                                           | What it means                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| `managedkafka.googleapis.com/Topic`                  | Expect Kafka clusters, but not their topics                            |
| `compute.googleapis.com/NetworkFirewallPolicy`       | Not listed under this name. `compute.googleapis.com/FirewallPolicy` is |
| `compute.googleapis.com/RegionNetworkFirewallPolicy` | The same                                                               |

The provider asks for these in a way that doesn't fail when a type is unknown,
so they can start working without a change. Until then nothing reports that
they are missing. This was checked in the documentation, not with a real scan.

## Cloudflare

An account API token with read access to what the source imports:

| Permission               | For                                    |
| ------------------------ | -------------------------------------- |
| Account Settings: Read   | `account`                              |
| Zone: Read               | `dns-zone`                             |
| Workers R2 Storage: Read | `bucket`                               |
| D1: Read                 | `database`                             |
| Queues: Read             | `queue`, and the triggers of functions |
| Workers Scripts: Read    | `function`                             |
| Zone WAF: Read           | `firewall`                             |
| DNS: Read                | `dns-record`, which is opt-in          |

An account is one scope, so one missing permission fails all of it. Leave out
the types the token can't read.

## GitHub

Reading the entity repo and opening the pull request takes `contents: write`
and `pull-requests: write` on that repo only.

[search]: https://docs.aws.amazon.com/resource-explorer/latest/apireference/API_Search.html
[config-price]: https://aws.amazon.com/config/pricing/

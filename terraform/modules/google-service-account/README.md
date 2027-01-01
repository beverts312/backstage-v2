# google-service-account

One Google service account, who may act as it, and what it can access, from a catalog
`Resource` of type `identity` and vendor `google`. The fields are in the
[field reference](../../../plugins/cloud-resources/docs/field-reference.md). It never makes a key.

Use it through [`google-identities`](../../google-identities), which resolves the references,
lets identities act as each other, and refuses to delete one by accident.

| Input                    | Meaning                                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `entity`                 | The decoded YAML.                                                                                                          |
| `project`                | ID of the project that holds the identities, and nothing else.                                                             |
| `entity_project`         | ID of the project of the entity's `account`. Must be the same.                                                             |
| `workload_identity_pool` | `projects/<number>/locations/global/workloadIdentityPools/<pool>`. Required when the entity trusts a repo.                 |
| `trusted_identities`     | The email for each `identity` in `trustedBy`. Only checked here: both accounts have to exist first, so the root grants it. |
| `resources`              | The `type`, `project` and `name` for each `resource` in `access`.                                                          |
| `resource_projects`      | IDs of the projects that identities can get access to.                                                                     |
| `excluded_buckets`       | Names of buckets that they can't.                                                                                          |

| Field in `spec`      | Service account                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `externalId`         | Email, as `name@project.iam.gserviceaccount.com`. Required. Google takes 6 to 30 characters for the name.    |
| `trustedBy.github`   | `roles/iam.workloadIdentityUser` for the repo's workflows, on one branch or all.                             |
| `trustedBy.identity` | `roles/iam.serviceAccountTokenCreator` for that account.                                                     |
| `trustedBy.service`  | Rejected: on Google Cloud, a workload is given its service account when it is deployed.                      |
| `access`             | One role on that one bucket or secret, from the table below. Grants that were made elsewhere are left alone. |

Outputs: `email`, and `roles`, the table below.

## Roles

| Level   | `bucket`                     | `secret`                                 |
| ------- | ---------------------------- | ---------------------------------------- |
| `read`  | `roles/storage.objectViewer` | `roles/secretmanager.secretAccessor`     |
| `write` | `roles/storage.objectUser`   | `roles/secretmanager.secretVersionAdder` |
| `admin` | `catalogIdentityBucketAdmin` | `catalogIdentitySecretAdmin`             |

The last two are custom roles, which each project with resources needs. Google's own can change
who has access, as `roles/storage.objectAdmin` can for objects. No permission here may end in
`setIamPolicy`:

- `catalogIdentityBucketAdmin`: `storage.buckets.get`, `storage.buckets.update`,
  `storage.objects.create`, `storage.objects.delete`, `storage.objects.get`,
  `storage.objects.list`, `storage.objects.update`
- `catalogIdentitySecretAdmin`: `secretmanager.secrets.get`, `secretmanager.versions.access`,
  `secretmanager.versions.add`, `secretmanager.versions.destroy`,
  `secretmanager.versions.disable`, `secretmanager.versions.enable`,
  `secretmanager.versions.get`, `secretmanager.versions.list`

The checks in this module only give good messages, as a pull request can change them. What stops
a role that isn't on the list is a
[condition](https://docs.cloud.google.com/iam/docs/setting-limits-on-granting-roles) on the
account that applies this. So a new role has to be added there too.

## The workload identity pool

Its provider for GitHub needs these attributes:

| Attribute                  | Value                                        |
| -------------------------- | -------------------------------------------- |
| `attribute.repository`     | `assertion.repository`                       |
| `attribute.repository_ref` | `assertion.repository + '/' + assertion.ref` |

- Give it a condition that lets in only your own repos, by `assertion.repository_owner_id`. Names
  can be taken over, IDs can't.
- Write a repo's name as GitHub does: upper and lower case matter.
- A workflow for a pull request or a tag doesn't count as its branch. One that runs on
  `pull_request_target` counts as the branch that the pull request is for.

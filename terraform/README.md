# Terraform

Manages cloud resources from the entity YAML in the catalog: the same file that
describes a resource in Backstage says how it is set up. So far it covers buckets and
identities:

| Folder                                   | Manages                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| this one                                 | Cloud Storage buckets of any Google project, with [`modules/gcs-bucket`](modules/gcs-bucket/README.md) |
| [`aws`](aws)                             | S3 buckets of one AWS account per run, with [`modules/s3-bucket`](modules/s3-bucket/README.md)         |
| [`google-identities`](google-identities) | Service accounts, with [`modules/google-service-account`](modules/google-service-account/README.md)    |
| [`aws-identities`](aws-identities)       | IAM roles of one AWS account per run, with [`modules/aws-iam-role`](modules/aws-iam-role/README.md)    |

They are separate, so that none needs the credentials of another. The ones for identities can
change who has access, which the others can't. Nothing is managed
until you list its files.

The [`new-bucket` template](../templates/new-bucket/template.yaml) writes entities for buckets in
both clouds, and [`new-identity`](../templates/new-identity/template.yaml) those for service accounts
and roles. Their forms have the same rules as the modules, so change them together.

## Usage

You need Terraform 1.9 or newer, a checkout of the repo with the entities, and
credentials that may manage buckets:

- Google Cloud: `gcloud auth application-default login`
- AWS: anything the AWS CLI takes, such as `AWS_PROFILE`

Create `terraform.tfvars` in the folder. Git ignores it. For Google Cloud, in this one:

```hcl
catalog_path = "../../catalog"
bucket_files = ["google/my-project/bucket/my-project-assets.yaml"]
```

For AWS, in `aws`:

```hcl
catalog_path = "../../../catalog"
account      = "aws-my-account"
bucket_files = ["aws/my-account/bucket/my-account-assets.yaml"]
```

Then, in the same folder:

```sh
terraform init
terraform plan
terraform apply
```

| Variable          | Meaning                                                                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_path`    | Path to the checkout.                                                                                                                                                              |
| `account`         | Only for AWS: the account's entity, as `name` or `namespace/name`. A run fails with credentials for another account, or a bucket in one.                                           |
| `bucket_files`    | Globs of the bucket entities to manage, relative to `catalog_path`. Default: none. A glob that matches nothing is an error.                                                        |
| `reference_files` | Globs of the entities that `account` and `encryptionKey` refer to. Default: `google/*/account/*.yaml` and `google/*/key/*.yaml`, or the same in `aws/`, where the importer writes. |

Each file must have one entity, as the importer writes them. A bucket's project or
AWS account is the `accountId` of its `account`.

## Identities

### On Google Cloud

`google-identities` takes other variables:

```hcl
catalog_path           = "../../../catalog"
account                = "google-my-identities"
resource_accounts      = ["google-my-project"]
excluded_buckets       = ["my-tfstate"]
workload_identity_pool = "projects/123456789012/locations/global/workloadIdentityPools/github"
identity_files         = ["google/my-identities/identity/my-identities-orders-api.yaml"]
```

| Variable                 | Meaning                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `account`                | Entity of the project that holds the identities. **Nothing else may be in it**, see below.                |
| `resource_accounts`      | Entities of the projects with buckets and secrets that identities can get access to. Default: none.       |
| `excluded_buckets`       | Names of buckets that no identity can get access to. Put the one with your state here.                    |
| `workload_identity_pool` | For GitHub Actions. [What it needs](modules/google-service-account/README.md#the-workload-identity-pool). |
| `identity_files`         | Globs of the identity entities to manage. Default: none.                                                  |
| `reference_files`        | Globs of what they refer to. Default: the accounts, buckets, identities and secrets in `google/*/`.       |

They have a project of their own because Google can limit which roles an account may grant, but not on
which service accounts. Whoever applies this could open up every other service account in the
project, so keep the accounts that run Terraform out of it too.

### On AWS

`aws-identities` manages the roles of one account:

```hcl
catalog_path     = "../../../catalog"
account          = "aws-my-account"
github_owner_ids = ["12345678"]
identity_files   = ["aws/my-account/identity/my-account-orders-api.yaml"]
```

| Variable           | Meaning                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `account`          | Entity of the account. Identities and what they access have to be in it.                                          |
| `github_owner_ids` | IDs of the GitHub users and organizations whose repos can be trusted, from `https://api.github.com/users/<name>`. |
| `excluded_buckets` | Names of buckets that no identity can get access to. Default: none.                                               |
| `identity_files`   | Globs of the identity entities to manage. Default: none.                                                          |
| `reference_files`  | Globs of what they refer to. Default: the accounts, buckets, identities, keys and secrets in `aws/*/`.            |

Every role is in the path `/catalog/`, so **no other tool may make roles there**. Before the first run, the
account needs [the boundary](modules/aws-iam-role/README.md#the-boundary), and GitHub's OIDC provider
if a repo is trusted.

### Deleting an identity

A cloud deletes an identity that is in use without a word. So removing the file or its
annotation fails the plan. To delete one:

1. Change its annotation to `cloud-resources.beverts312.io/terraform: delete`, and take it out of
   the `trustedBy` of others. Apply that.
2. Remove the file.

Google can restore it for 30 days, with `gcloud iam service-accounts undelete`. One that is made
again with the same name is a new account, without the access that others gave to the old one.

AWS can't restore a role. It also refuses to delete one that got policies elsewhere.

### Managing a service account that exists

It has to be in the project for identities. Import it with the first plan:

```hcl
import {
  to = module.google_service_account["default/my-identities-orders-api"].google_service_account.this
  id = "projects/my-identities/serviceAccounts/orders-api@my-identities.iam.gserviceaccount.com"
}
```

Its grants need no import: adding one that exists changes nothing. Grants that the entity doesn't
have stay, and the plan doesn't show them.

### Managing a role that exists

It has to be in the path `/catalog/`, which can't be changed afterwards. So a role elsewhere has to be
made again. Import one in the path with the first plan, by its name:

```hcl
import {
  to = module.aws_iam_role["default/my-account-orders-api"].aws_iam_role.this
  id = "orders-api"
}
```

Its trust policy is replaced, so compare it in the plan. It gets the boundary, which can take away access
that it uses. Its other policies stay, and the plan doesn't show them.

## Managing a bucket that exists

Applying would fail, because the name is taken. Import the bucket first, with a
block in a file such as `imports.tf`. The key is the entity's `namespace/name`.

On Google Cloud, the `id` is `project/bucket`:

```hcl
import {
  to = module.gcs_bucket["default/my-project-assets"].google_storage_bucket.this
  id = "my-project/my-assets"
}
```

On AWS, each setting is a resource of its own. Import the bucket, and those that the
entity sets. The `id` is `bucket@region`:

```hcl
import {
  to = module.s3_bucket["default/my-account-assets"].aws_s3_bucket.this
  id = "my-assets@us-east-1"
}

import {
  to = module.s3_bucket["default/my-account-assets"].aws_s3_bucket_versioning.this[0]
  id = "my-assets@us-east-1"
}
```

| Field            | Resource                                                     |
| ---------------- | ------------------------------------------------------------ |
| `versioning`     | `aws_s3_bucket_versioning.this[0]`                           |
| `publicAccess`   | `aws_s3_bucket_public_access_block.this[0]`                  |
| `encryptionKey`  | `aws_s3_bucket_server_side_encryption_configuration.this[0]` |
| `lifecycleRules` | `aws_s3_bucket_lifecycle_configuration.this[0]`              |
| `cors`           | `aws_s3_bucket_cors_configuration.this[0]`                   |

Without its import, a setting is written over what the bucket has, and the plan only
shows that it is added. Import lifecycle and CORS rules to see what would be lost.

Read the plan before you apply it. On Google Cloud, what the entity doesn't say is set to
its default, so add what the plan would undo, such as the storage class or lifecycle
rules, to the YAML. A bucket that uses ACLs is switched to uniform access, which ignores
them. On AWS, only tags are: add them to `labels`. The importer writes `versioning: false`
for a bucket that never had versioning, which plans to change it from disabled to
suspended. Nothing else changes with that, but it can't be undone.

Leave out buckets that cloud services and tools create, such as `gcf-v2-sources-*` and
`aws-sam-cli-managed-*`.

## Things to know

- **State is local**, in `terraform.tfstate` in the folder, and Git ignores it.
  It is the only record of what Terraform manages, so back it up.
- **On AWS, every account needs its own state.** With the state of another account,
  Terraform would plan to delete that one's buckets. Use a workspace or a backend for each.
- **Removing a file, or its glob, plans to delete the bucket.** The cloud refuses
  while the bucket has objects in it. On AWS, its settings can be gone by then, such as
  the public access block. To stop managing a bucket and keep it, first run
  `terraform state rm 'module.gcs_bucket["default/my-project-assets"]'`, or the same with
  `module.s3_bucket`.
- **The importer can undo an edit.** It owns `region`, `versioning`,
  `publicAccess` and `encryptionKey`, and sets them to what it finds in the
  cloud. Apply an edit before the next import, or list the field in the entity's
  [`unmanaged-fields` annotation](../plugins/cloud-resources-import/README.md#annotations).
- **Changing `region` or `externalId` replaces the bucket.** That fails while it
  has objects in it.

## Adding a resource type

1. Add `modules/<name>`, which takes one decoded `entity` and what its references
   resolve to. Validate the entity there: Terraform reads the YAML directly, so
   the catalog's checks don't apply.
2. In `main.tf` of the cloud's folder, load its files from a new `*_files` variable that
   defaults to `[]`, and call the module with `for_each` over the entities.
3. Add entities to `tests/fixtures`, and tests.

## Tests

These need no credentials. Run them here, in `aws`, in `aws-identities` and in `google-identities`, as
[CI](../.github/workflows/terraform.yml) does:

```sh
terraform fmt -check -recursive
terraform init
terraform validate
terraform test
```

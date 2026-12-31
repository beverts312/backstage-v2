# Terraform

Manages cloud resources from the entity YAML in the catalog: the same file that
describes a resource in Backstage says how it is set up. So far it covers buckets:

| Folder       | Manages                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| this one     | Cloud Storage buckets of any Google project, with [`modules/gcs-bucket`](modules/gcs-bucket/README.md) |
| [`aws`](aws) | S3 buckets of one AWS account per run, with [`modules/s3-bucket`](modules/s3-bucket/README.md)         |

They are separate, so that neither needs the other's credentials. Nothing is managed
until you list its files.

The [`new-bucket` template](../templates/new-bucket/template.yaml) writes entities for buckets in
both clouds. Its form has the same rules as the modules, so change them together.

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

These need no credentials. Run them here and in `aws`, as
[CI](../.github/workflows/terraform.yml) does:

```sh
terraform fmt -check -recursive
terraform init
terraform validate
terraform test
```

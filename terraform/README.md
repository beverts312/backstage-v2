# Terraform

Manages cloud resources from the entity YAML in the catalog: the same file that
describes a resource in Backstage says how it is set up. So far it covers
Cloud Storage buckets, with [`modules/gcs-bucket`](modules/gcs-bucket/README.md).

Nothing is managed until you list its files.

## Usage

You need Terraform 1.9 or newer, a checkout of the repo with the entities, and
Google credentials (`gcloud auth application-default login`) that may manage
buckets in their projects.

Create `terraform.tfvars` in this folder. Git ignores it.

```hcl
catalog_path = "../../catalog"
bucket_files = ["google/my-project/bucket/my-project-assets.yaml"]
```

Then:

```sh
terraform init
terraform plan
terraform apply
```

| Variable          | Meaning                                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_path`    | Path to the checkout.                                                                                                                                       |
| `bucket_files`    | Globs of the bucket entities to manage, relative to `catalog_path`. Default: none. A glob that matches nothing is an error.                                 |
| `reference_files` | Globs of the entities that `account` and `encryptionKey` refer to. Default: `google/*/account/*.yaml` and `google/*/key/*.yaml`, where the importer writes. |

Each file must have one entity, as the importer writes them. A bucket's project
is the `accountId` of its `account`.

## Managing a bucket that exists

Applying would fail, because the name is taken. Import the bucket first, with a
block in a file such as `imports.tf`. The key is the entity's `namespace/name`, and
the `id` is `project/bucket`:

```hcl
import {
  to = module.gcs_bucket["default/my-project-assets"].google_storage_bucket.this
  id = "my-project/my-assets"
}
```

Read the plan before you apply it. What the entity doesn't say is set to its
default, so add what the plan would undo, such as the storage class or lifecycle rules, to
the YAML. A bucket that uses ACLs is switched to uniform access, which ignores
them.

Leave out buckets that Google services create, such as `gcf-v2-sources-*`.

## Things to know

- **State is local**, in `terraform.tfstate` in this folder, and Git ignores it.
  It is the only record of what Terraform manages, so back it up.
- **Removing a file, or its glob, plans to delete the bucket.** Google refuses
  while the bucket has objects in it. To stop managing a bucket and keep it, run
  `terraform state rm 'module.gcs_bucket["default/my-project-assets"]'` first.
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
2. In `main.tf`, load its files from a new `*_files` variable that defaults to
   `[]`, and call the module with `for_each` over the entities.
3. Add entities to `tests/fixtures`, and tests.

## Tests

These need no credentials:

```sh
terraform fmt -check -recursive
terraform init
terraform validate
terraform test
```

# gcs-bucket

One Cloud Storage bucket, from a catalog `Resource` of type `bucket` and vendor
`google`. The fields are in the
[field reference](../../../plugins/cloud-resources/docs/field-reference.md).

```hcl
module "bucket" {
  source = "./modules/gcs-bucket"

  entity  = yamldecode(file("bucket.yaml"))
  project = "my-project"
}
```

| Input          | Meaning                                                                     |
| -------------- | --------------------------------------------------------------------------- |
| `entity`       | The decoded YAML.                                                           |
| `project`      | ID of the bucket's project.                                                 |
| `kms_key_name` | `projects/…/cryptoKeys/…`. Required when the entity has an `encryptionKey`. |

| Field in `spec`  | Bucket                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| `externalId`     | Name. Required.                                                                                              |
| `region`         | Location. Required.                                                                                          |
| `versioning`     | Object versioning. Not changed when left out.                                                                |
| `publicAccess`   | `false` enforces public access prevention. `true` doesn't make the bucket public: that takes an IAM binding. |
| `encryptionKey`  | Default key. The project's Cloud Storage service agent must be allowed to use it.                            |
| `storageClass`   | Default storage class. `STANDARD` when left out.                                                             |
| `labels`         | Labels. Others on the bucket are left alone, and the provider adds `goog-terraform-provisioned`.             |
| `lifecycleRules` | Lifecycle rules.                                                                                             |
| `cors`           | CORS rules.                                                                                                  |

Every bucket has uniform bucket-level access, and is never deleted while it has
objects in it.

Outputs: `name` and `url`.

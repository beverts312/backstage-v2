# s3-bucket

One S3 bucket, from a catalog `Resource` of type `bucket` and vendor `aws`. The
fields are in the
[field reference](../../../plugins/cloud-resources/docs/field-reference.md).

```hcl
module "bucket" {
  source = "./modules/s3-bucket"

  entity            = yamldecode(file("bucket.yaml"))
  account_id        = "111122223333"
  entity_account_id = "111122223333"
}
```

| Input               | Meaning                                                          |
| ------------------- | ---------------------------------------------------------------- |
| `entity`            | The decoded YAML.                                                |
| `account_id`        | ID of the account that the run manages.                          |
| `entity_account_id` | The `accountId` of the entity's `account`. Must be the same.     |
| `kms_key_arn`       | ARN of the key. Required when the entity has an `encryptionKey`. |

| Field in `spec`  | Bucket                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `externalId`     | `arn:aws:s3:::<name>`, which gives the name. Required.                                                                   |
| `region`         | A single region, such as `us-east-1`. Required.                                                                          |
| `versioning`     | `true` enables it, `false` suspends it. Not managed when left out.                                                       |
| `publicAccess`   | `false` turns on all four public access blocks, `true` turns them off. Neither adds a policy. Not managed when left out. |
| `encryptionKey`  | SSE-KMS with this key, which must be in the bucket's region, and a bucket key. S3's own encryption when left out.        |
| `storageClass`   | Rejected: S3 buckets have no default class. Use a `set-storage-class` rule.                                              |
| `labels`         | Tags. Others on the bucket are removed.                                                                                  |
| `lifecycleRules` | Lifecycle rules. See below.                                                                                              |
| `cors`           | CORS rules. `responseHeaders` are the headers that a page may send, and those that it may read. `*` is rejected in them. |

A bucket is never deleted while it has objects in it.

**To turn a setting off, set it to the other value.** Taking `publicAccess` out of a
managed entity removes the bucket's public access block, even if it was `false`. Taking
`versioning` out suspends versioning.

Outputs: `name` and `arn`.

## Lifecycle rules

S3 has separate conditions for current and old versions, so the same rule can do
something else than on Google Cloud:

- `ageDays` is for current versions. With versioning on, `delete` with `ageDays` only
  adds a delete marker, and the object stays as an old version. Add a rule with
  `noncurrentDays` to delete those. On Google Cloud, `ageDays` applies to old versions too.
- `noncurrentDays` is for old versions. `newerVersions` is how many of them to keep, 100 at
  most, and needs `noncurrentDays`.
- `ageDays` can't be together with either of these. Use two rules.
- `set-storage-class` takes `STANDARD_IA`, `ONEZONE_IA`, `INTELLIGENT_TIERING`,
  `GLACIER_IR`, `GLACIER` or `DEEP_ARCHIVE`.
- A rule with several `prefixes` becomes one S3 rule for each.

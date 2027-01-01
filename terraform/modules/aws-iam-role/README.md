# aws-iam-role

One IAM role, who may act as it, and what it can access, from a catalog `Resource` of type
`identity` and vendor `aws`. The fields are in the
[field reference](../../../plugins/cloud-resources/docs/field-reference.md). It never makes a key.

Use it through [`aws-identities`](../../aws-identities), which resolves the references, and
refuses to delete a role by accident.

| Input                | Meaning                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| `entity`             | The decoded YAML.                                                                                        |
| `account_id`         | ID of the AWS account that the run manages.                                                              |
| `entity_account_id`  | The `accountId` of the entity's `account`. Must be the same.                                             |
| `github_owner_ids`   | GitHub's IDs of the owners whose repos can be trusted. Required when the entity trusts a repo.           |
| `trusted_identities` | The ARN for each `identity` in `trustedBy`.                                                              |
| `may_act_as`         | ARNs of the roles that have this one in their `trustedBy`.                                               |
| `resources`          | The `type`, `account_id`, `arn`, `encrypted` and `key_arn` (of its `encryptionKey`) for each `resource`. |
| `excluded_buckets`   | Names of buckets that no identity can get access to.                                                     |

| Field in `spec` | Role                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `externalId`    | ARN, as `arn:aws:iam::123456789012:role/catalog/name`. Required, and the path is always `/catalog/`.          |
| `trustedBy`     | The trust policy, see below. At least one entry, as AWS has no role that nobody can act as.                   |
| `access`        | An inline policy, `catalog-access`, with a statement per resource. Other policies on the role are left alone. |

Outputs: `arn`, `may_act_as`, and `actions` and `key_actions`, the tables below.

## Trust

- **`github`** needs GitHub's OIDC provider in the account, with the audience `sts.amazonaws.com`. The
  role checks the repo, the branch and the owner's ID. It doesn't rely on `sub`, which has IDs in it
  for repos that were made since July 2026.
  - Write a repo's name as GitHub does: upper and lower case matter.
  - A pull request or a tag doesn't count as its branch. `pull_request_target` counts as the branch
    that the pull request is for.
  - A repo with a customized `sub` that doesn't start with `repo:` can't sign in.
- **`service`** is one of these. Those that can say for which account they act are limited to ours:

  | Service                   | Limited to our account |
  | ------------------------- | ---------------------- |
  | `ecs-tasks.amazonaws.com` | Yes                    |
  | `lambda.amazonaws.com`    | Not supported by AWS   |
  | `scheduler.amazonaws.com` | Yes                    |
  | `states.amazonaws.com`    | Yes                    |

  EC2 isn't on the list, as it needs an instance profile too, which this doesn't make.

- **`identity`** is another role in the account. Both sides have to agree, so the trusted role gets a
  policy that lets it, if it is managed here too. If it isn't, give it `sts:AssumeRole` on this one
  yourself. The trust is by name, so a role that is made again with the same name has it again.

## Access

| Level   | `bucket`                                                                                                              | `secret`                                                            |
| ------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `read`  | `GetBucketLocation`, `GetObject`, `ListBucket`                                                                        | `DescribeSecret`, `GetSecretValue`                                  |
| `write` | `read`, `PutObject`, `DeleteObject`, `AbortMultipartUpload`, `ListBucketMultipartUploads`, `ListMultipartUploadParts` | `PutSecretValue`                                                    |
| `admin` | `write`, and get and put `BucketCORS`, `BucketVersioning`, `EncryptionConfiguration` and `LifecycleConfiguration`     | `read`, `write`, `ListSecretVersionIds`, `UpdateSecretVersionStage` |

None can change who has access, such as with a bucket's policy, ACL or public access block. None covers
old versions of objects.

If the bucket or secret has an `encryptionKey`, the role can also use that key, but only through S3 or
Secrets Manager: `kms:Decrypt`, and for `write` and `admin` `kms:GenerateDataKey`. **The key's own policy
has to allow it too.** The default one does, as it leaves access to the account's IAM policies.

## The boundary

Every role has the policy `catalog-identity-boundary` as its
[permissions boundary](https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html):
the most that it can do, whatever its policies say. [boundary.json](boundary.json) is that policy. It
allows the actions above and acting as other roles in `/catalog/`, only in the role's own account.

Terraform doesn't make it, because whoever applies this must not be able to change it. So make it
first, outside the path `/catalog/`:

```sh
aws iam create-policy --policy-name catalog-identity-boundary --policy-document file://boundary.json
```

- It doesn't limit which buckets and secrets. If a bucket has Terraform's state, add a statement that
  denies `s3:*` on it, as `excluded_buckets` is only a check in the plan.
- After adding an action to a level, add it to `boundary.json`, which a test checks, and update the
  policy in each account.

The checks in this module only give good messages, as a pull request can change them. What stops a role
without the boundary is the policy of the account that applies this: it may only make and change roles
in `/catalog/`, and only with this boundary.

## Limits

AWS allows 2048 characters for a trust policy, which is enough for about 4 entries of `github`, and 10,240
for the inline policy. The plan fails above that.

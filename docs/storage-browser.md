# Browsing buckets

The page of an S3 or Cloud Storage bucket in the catalog has a tab **Objects**, to
browse, download, upload and delete its files. Nobody has it by default.

It works for every `Resource` of type `bucket` with the vendor `aws` or `google`, without
listing them anywhere. That takes two things: people who may, and credentials for the
backend.

> **This is powerful access.** Buckets can hold secrets, such as those in Terraform
> state. They also have catalog and media files, so a storage admin can see contacts and
> media assets that are otherwise hidden from them, and change entities. Keep the list
> short.

## Who may

In the app config, list users or groups. There is one level: they may do everything.

```yaml
global:
  storage:
    admin:
      - user:default/jane
      - group:default/admins
```

Groups count if the user is a direct member. Backstage has to be restarted. Permissions
have to be on (`permission.enabled: true`, as in `app-config.yaml`), as Backstage
otherwise allows everyone everything.

## Setting up AWS

The backend has one key. For a bucket in another account it assumes a role there, by
default `OrganizationAccountAccessRole`, which AWS makes in accounts that are created
from an organization. The account is that of the bucket's entity: its `spec.account` has
an `accountId`.

That role is an administrator, so the backend limits each of its sessions to the objects of
one bucket. S3 also refuses the bucket if another account owns it.

1. In the management account, make an IAM user with this policy, and an access key for it:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "sts:AssumeRole",
         "Resource": "arn:aws:iam::*:role/OrganizationAccountAccessRole"
       }
     ]
   }
   ```

   The key can do as much as the role can in every account, so guard it well. It is safer
   to make a role with only the rights below in each account, and set
   `storage.aws.role` to its name.

2. For buckets in the account of the key itself no role is assumed. Give the user these
   rights on them: `s3:ListBucket` on the bucket, and `s3:GetObject`, `s3:PutObject`,
   `s3:DeleteObject` and `s3:AbortMultipartUpload` on its objects. Buckets with a KMS key
   also need `kms:Decrypt` and `kms:GenerateDataKey` on that.

## Setting up Google Cloud

Make a service account, give it `roles/storage.objectUser` on each project whose buckets
you want to browse, and save its key where the deployment can read it:

```sh
project=my-project
browser=backstage-storage-browser

gcloud iam service-accounts create "$browser" --project="$project" \
  --display-name="Backstage storage browser"

# Again for every project, or once for a folder or the organization.
gcloud projects add-iam-policy-binding "$project" \
  --member="serviceAccount:$browser@$project.iam.gserviceaccount.com" \
  --role=roles/storage.objectUser

# This is a secret: don't commit or share it.
gcloud iam service-accounts keys create deploy/local/storage-browser.json \
  --project="$project" \
  --iam-account="$browser@$project.iam.gserviceaccount.com"
```

For only some buckets, give it the role on those instead, with
`gcloud storage buckets add-iam-policy-binding`.

## Turning it on

1. In `deploy/.env`, set `STORAGE_AWS_ACCESS_KEY_ID` and
   `STORAGE_AWS_SECRET_ACCESS_KEY`, and add the config file to what is already in
   `BACKSTAGE_EXTRA_ARGS`:

   ```sh
   BACKSTAGE_EXTRA_ARGS=--config app-config.storage.yaml
   ```

   If you use only one of AWS and Google Cloud, leave the other out: copy the part you
   need to a file in `deploy/local`, and add that one.

2. Set `global.storage.admin`, in `app-config.yaml` or in a file in `deploy/local`.
3. Build and restart with `./deploy/deploy-local.sh`.
4. Open a bucket in the catalog, and its tab **Objects**.

## Troubleshooting

- **There is no tab:** you aren't in `global.storage.admin`, or the entity has no usable
  `vendor` and `externalId`. Reload the page after a change, as the app asks once.
- **"Backstage has no access to this bucket":** the log has the reason, starting with
  `Failed to list`. Often a role can't be assumed, or a Google project has no binding yet.
- **"The bucket's entity needs an account with an accountId":** set `spec.account` of the
  bucket to the entity of its AWS account.

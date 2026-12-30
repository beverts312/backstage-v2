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

It is also there for [file systems that Backstage mounts](media/storage-locations.md#a-nas-or-other-file-system), such as shares of a
NAS, to browse and download only. Those need no credentials. The same people may.

Media assets use the same credentials, for buckets that are
[media stores](media/storage-locations.md#a-bucket-in-the-catalog). That works without any storage admin. Storage
admins can also [import a file](media/index.md#import-files) as a media asset.

## Size and cost

Everyone who is signed in and can see a bucket's entity also sees a card **Storage** on
its overview, with how large it is and about what that costs a month. They need no access
to its files for that.

- **The size** is what CloudWatch or Cloud Monitoring reports once a day. It includes old
  versions and unfinished uploads. A new bucket has none for up to a day, and an empty one
  may never have.
- **The cost** is that size at the list prices in USD. It leaves out requests, retrieval,
  traffic, minimum storage durations, discounts and free tiers.

Built in are the prices of S3 in `us-east-1`, `us-east-2` and `us-west-2`, and of Cloud
Storage in `us-central1` and the multi-region `us`. For others the card only has the size,
until you set their prices. These also go before the built-in ones:

```yaml
storage:
  prices:
    - vendor: aws # or google
      region: eu-west-1 # or the location of a Cloud Storage bucket
      usdPerGiBMonth:
        STANDARD: 0.023
        GLACIER_IR: 0.005
```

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
one bucket, or to reading metrics. S3 also refuses the bucket if another account owns it.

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

3. For the size of buckets, `cloudwatch:GetMetricData` on `*` is needed too: for the user,
   and for the role if you made your own. `OrganizationAccountAccessRole` has it.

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

For the size of buckets, also give it `roles/monitoring.viewer` on each project, in the
same way as the first role. The project is that of the bucket's entity: its
`spec.account` has an `accountId`.

## Turning it on

1. In `deploy/.env`, set `STORAGE_AWS_ACCESS_KEY_ID` and `STORAGE_AWS_SECRET_ACCESS_KEY`.
2. Add this to `deploy/local/app-config.local.yaml`; see
   [Deployment](deployment.md#configuration). If you use only one of AWS and Google Cloud,
   leave the other out:

   ```yaml
   global:
     storage:
       admin:
         - group:default/admins

   storage:
     aws:
       credentials:
         accessKeyId: ${STORAGE_AWS_ACCESS_KEY_ID}
         secretAccessKey: ${STORAGE_AWS_SECRET_ACCESS_KEY}
       # Assumed for buckets in other accounts than that of the key.
       role: OrganizationAccountAccessRole
     google:
       credentials:
         $file: ./storage-browser.json
   ```

3. Restart with `./deploy/deploy-local.sh --recreate`.
4. Open a bucket in the catalog, and its tab **Objects**.

## Troubleshooting

- **There is no tab:** you aren't in `global.storage.admin`, or the entity has no usable
  `vendor` and `externalId`. Reload the page after a change, as the app asks once.
- **"Backstage has no access to this bucket":** the log has the reason, starting with
  `Failed to list` or `Failed to get the size`. Often a role can't be assumed, or a Google project has no binding yet.
- **The card has no cost:** there is no price for the region or a storage class. Set it in
  `storage.prices`.
- **"The bucket's entity needs an account with an accountId":** set `spec.account` of the
  bucket to the entity of its AWS account or Google Cloud project.

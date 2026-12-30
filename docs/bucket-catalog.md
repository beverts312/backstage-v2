# Entities from a bucket

Besides GitHub, the catalog can read entities from YAML files in a private Google
Cloud Storage bucket, `evertsenterprises-catalog`. Backstage only reads the bucket. It
looks every 10 minutes, so a file that is added, changed or deleted shows in the
catalog soon after.

```text
gs://evertsenterprises-catalog/**/*.yaml ──> Backstage, every 10 minutes ──> catalog
```

Files can be in any folder, end in `.yaml` or `.yml`, and have several entities. They
look the same as a `catalog-info.yaml`.

This is only for YAML files. Backstage never looks for audio, video or images in a bucket.
To make an asset of one, see [Media assets](media/index.md#import-files), which also
has a bucket of its own for YAML.

## Setting up Google Cloud

This is done once, with `gcloud`, signed in as someone who may administer the
project. Run it in the checkout that production runs from:

```sh
project=ee-main-f6604 # or another project
bucket=evertsenterprises-catalog
reader=backstage-catalog-reader

# The bucket, which can't be made public. Ours is made with Terraform, so skip this
# unless you use another one.
gcloud storage buckets create "gs://$bucket" --project="$project" \
  --location=us-central1 --uniform-bucket-level-access --public-access-prevention

# An account that can only read it.
gcloud iam service-accounts create "$reader" --project="$project" \
  --display-name="Backstage catalog reader"
gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
  --member="serviceAccount:$reader@$project.iam.gserviceaccount.com" \
  --role=roles/storage.objectViewer

# Its key. This is a secret: don't commit or share it.
gcloud iam service-accounts keys create deploy/local/gcs-reader.json \
  --project="$project" --iam-account="$reader@$project.iam.gserviceaccount.com"
```

If the second-to-last command says that the account doesn't exist, wait a minute and
run it again.

## Turning it on

1. Add this to `deploy/local/app-config.local.yaml`; see
   [Deployment](deployment.md#configuration):

   ```yaml
   gcs:
     # Only for these buckets. GOOGLE_APPLICATION_CREDENTIALS would also apply to
     # other plugins that use Google Cloud.
     credentials:
       $file: ./gcs-reader.json
     buckets:
       - name: evertsenterprises-catalog

   catalog:
     providers:
       gcs:
         evertsenterprises:
           bucket: evertsenterprises-catalog
           pattern: '**/*.{yaml,yml}'
           # Whoever can write to the bucket can change these. Don't add User or
           # Group without need, as they decide who can sign in.
           allow: [Component, System, API, Resource]
           schedule:
             frequency: { minutes: 10 }
             timeout: { minutes: 3 }
   ```

2. Restart with `./deploy/deploy-local.sh --recreate`.

3. Upload a file, such as this `example.yaml`:

   ```yaml
   apiVersion: backstage.io/v1alpha1
   kind: System
   metadata:
     name: bucket-example
     description: From a file in a bucket.
   spec:
     owner: my-team # a group or user in the catalog
   ```

   ```sh
   gcloud storage cp example.yaml gs://evertsenterprises-catalog/
   ```

4. Within 10 minutes it is at `/catalog/default/system/bucket-example`. The log has a
   line for each scan, starting with `Scanned bucket evertsenterprises-catalog`.

To replace the key, create a new one in the same place, run
`./deploy/deploy-local.sh --recreate`, and then delete the old one in Google Cloud.

## What is allowed

Whoever can write to the bucket can change these entities, so only let people do that
who may change the catalog. Only `Component`, `System`, `API` and `Resource` are
allowed. Others are left out and logged. Think twice before adding `User` or `Group`, as
those decide who can sign in and what they may do.

An entity that also comes from GitHub isn't replaced: the first one stays.

To treat a folder differently, add another entry under `catalog.providers.gcs`, with
its own `pattern`, `allow` and `schedule`. Give them patterns that don't overlap. The
[module's README](../plugins/catalog-backend-module-gcs/README.md) has all settings,
and what happens when something fails.

## Troubleshooting

- **Backstage doesn't start:** check that `deploy/local/gcs-reader.json` is there and
  is a whole key file. The log says which setting is wrong.
- **The log says access is denied:** the account needs `roles/storage.objectViewer` on
  the bucket. Existing entities stay in the meantime.
- **An entity is missing:** look for its file's name in the log. The file may be
  broken, its kind may not be allowed, or the entity may already come from elsewhere.
- **A deleted entity stays:** nothing is removed while a file has been broken since
  the last start, or when no file is left at all. The log says which.

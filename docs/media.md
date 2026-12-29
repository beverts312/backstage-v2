# Media assets

Backstage can show and play audio, video and images that are in a bucket or in a folder on
the production machine. This is how to get from there to an asset that plays at `/media`.

An asset is a YAML file in the catalog repo that names its media files. Backstage doesn't
look for media files by itself, and doesn't make thumbnails or smaller copies.

A file in a bucket goes from the bucket to the browser, and not through ngrok. A file in a
folder does go through ngrok, so keep big ones in a bucket.

A place with media files is called a store. You need at least one:

| Store                                                   | Set it up                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------- |
| An S3 or Google Cloud Storage bucket in the catalog     | [On its entity](#a-bucket-in-the-catalog), then [step 3](#3-add-an-asset) |
| A folder, Wasabi, or a bucket that isn't in the catalog | In the app config, with steps [1](#1-give-access-to-the-files) to 3       |

The names here, such as `acme-media`, are examples.

## A bucket in the catalog

An Amazon S3 or Google Cloud Storage bucket that has an entity in the
[catalog repo](https://github.com/beverts312/catalog), under `aws/` or `google/`, needs no
settings of its own here.

Do this once, for all buckets:

1. Give Backstage access to them, as for the storage browser on
   [AWS](storage-browser.md#setting-up-aws) or
   [Google Cloud](storage-browser.md#setting-up-google-cloud). You don't need storage admins
   for it. Reading is enough for media.
2. Let browsers load files from them, in `deploy/local/app-config.local.yaml`:

   ```yaml
   backend:
     csp:
       # For Google Cloud Storage, and for S3 buckets in one region.
       media-src:
         - "'self'"
         - https://storage.googleapis.com
         - https://*.s3.us-east-1.amazonaws.com
       img-src:
         - "'self'"
         - 'data:'
         - https://storage.googleapis.com
         - https://*.s3.us-east-1.amazonaws.com
   ```

3. In `deploy/.env`, add both files to `BACKSTAGE_EXTRA_ARGS`, and restart Backstage with
   `./deploy/deploy-local.sh --recreate`:

   ```sh
   BACKSTAGE_EXTRA_ARGS=--config app-config.storage.yaml --config local/app-config.local.yaml
   ```

   If you use only one of AWS and Google Cloud, first see
   [Turning it on](storage-browser.md#turning-it-on).

Then, for each bucket, add `media` to the `spec` of its entity in the catalog repo:

```yaml
spec:
  type: bucket
  # …
  media:
    store: raw # its name in assets
    path: films # optional: only this folder
```

Once that is on `main` and the catalog has read it, the log says
`Media stores from the catalog: raw`. Go on with [step 3](#3-add-an-asset).

- Neither the importer nor Terraform touches `media`.
- If you take `media` or the bucket out, its assets stay in the catalog, but their files don't
  load.
- If a bucket is in `media.stores` already, take it out there, and use the same name here.

## 1. Give access to the files

### Wasabi or Amazon S3

1. Make a bucket that isn't public.
2. Make a policy, with the name of the bucket in both places:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "s3:ListBucket",
         "Resource": "arn:aws:s3:::acme-media"
       },
       {
         "Effect": "Allow",
         "Action": "s3:GetObject",
         "Resource": "arn:aws:s3:::acme-media/*"
       }
     ]
   }
   ```

   Wasabi uses the same format, also with `arn:aws`. Backstage only reads the files.

3. Make a user that has only this policy, and an access key for it.
4. Put the key in `deploy/.env`:

   ```sh
   MEDIA_ACCESS_KEY_ID=…
   MEDIA_SECRET_ACCESS_KEY=…
   ```

The bucket needs no CORS settings.

### Google Cloud Storage

Run this in the checkout that production runs from, signed in as someone who may
administer the project:

```sh
project=acme-project
bucket=acme-media
account=backstage-media

gcloud storage buckets create "gs://$bucket" --project="$project" \
  --location=us-central1 --uniform-bucket-level-access --public-access-prevention
gcloud iam service-accounts create "$account" --project="$project"
gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
  --member="serviceAccount:$account@$project.iam.gserviceaccount.com" \
  --role=roles/storage.objectViewer

# Its key. This is a secret: don't commit or share it.
gcloud iam service-accounts keys create deploy/local/media-gcs.json \
  --project="$project" --iam-account="$account@$project.iam.gserviceaccount.com"
```

### A folder

Put its full path in `deploy/.env`. In Backstage it is `/media`:

```sh
MEDIA_FOLDER=/Volumes/media
```

- Docker needs access to it. In Docker Desktop, that is under Settings → Resources → File
  sharing.
- On Linux, the user with the ID 1000 has to be able to read it.
- Put at least one file in it. **An empty folder counts as a disk that isn't mounted.**

## 2. Tell Backstage about them

Make `deploy/local/app-config.local.yaml`, or add this to it. Leave out what you don't use:

```yaml
s3:
  buckets:
    - name: acme-media
      region: eu-central-1
      endpoint: https://s3.eu-central-1.wasabisys.com # leave it out for Amazon S3
      credentials:
        accessKeyId: ${MEDIA_ACCESS_KEY_ID}
        secretAccessKey: ${MEDIA_SECRET_ACCESS_KEY}

media:
  stores:
    - { name: archive, type: s3, bucket: acme-media }
    - { name: nas, type: file, root: /media }

backend:
  # Browsers only load files from these hosts. For Amazon S3, it is
  # https://<bucket>.s3.<region>.amazonaws.com.
  csp:
    media-src: ["'self'", 'https://acme-media.s3.eu-central-1.wasabisys.com']
    img-src:
      ["'self'", 'data:', 'https://acme-media.s3.eu-central-1.wasabisys.com']
```

For Google Cloud Storage, use this instead of `s3`, a store with `type: gcs`, and
`https://storage.googleapis.com` as the host:

```yaml
gcs:
  credentials:
    $file: ./media-gcs.json
  buckets:
    - name: acme-media
```

**A list in this file replaces the same list in other files.** With
[entities from a bucket](bucket-catalog.md), `gcs.buckets` needs that bucket too, and the
account of `gcs.credentials` needs access to both.

In `deploy/.env`, make sure that `BACKSTAGE_EXTRA_ARGS` has the file, after any others:

```sh
BACKSTAGE_EXTRA_ARGS=--config local/app-config.local.yaml
```

Then restart Backstage:

```sh
./deploy/deploy-local.sh --recreate
```

The log has a line with `Media stores enabled`, and the names of the stores.

## 3. Add an asset

Put its files in the bucket or folder. Browsers play MP4 with H.264, WebM, MP3 and M4A. Then
add a file to the folder `media` of the
[catalog repo](https://github.com/beverts312/catalog) that names them. They can be in several
stores, such as a big original in a bucket and a small copy in a folder:

```yaml
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: beach-sunrise
  title: Beach at sunrise
spec:
  type: video
  owner: group:default/admins
  files:
    - role: original
      store: archive
      path: beach-sunrise/original.mov
      mimeType: video/quicktime
    - role: proxy
      store: nas
      path: beach-sunrise/proxy.mp4
      mimeType: video/mp4
    - role: thumbnail
      store: archive
      path: beach-sunrise/thumb.jpg
      mimeType: image/jpeg
```

- `store` is the name from `spec.media` of the bucket, or from `media.stores`. `path` starts at
  the store, so without the `path` in `spec.media`.
- The page plays the first file that the browser can: the `proxy`, then the `original`. At
  `/media`, an asset without a `thumbnail` has an icon.
- [media-common](../plugins/media-common/README.md#fields) lists every field.

> [!IMPORTANT]
> Everyone who can sign in sees an asset, unless it has `access` with `readers`; see
> [Who sees what](#who-sees-what).

It shows at `/media` once the catalog has read the repo again. **Edit** on its page
changes it with a commit to `main`, for which `GITHUB_TOKEN` in `deploy/.env` has to be able to write to the contents of
the repo.

## Who sees what

Someone who can see an asset can also download all of its files.

| Who                                                | Can                                         |
| -------------------------------------------------- | ------------------------------------------- |
| Everyone who can sign in                           | See it, unless it has `spec.access.readers` |
| `spec.access.readers`                              | See it                                      |
| `spec.access.editors`                              | Also change its title, tags and so on       |
| The owner, `spec.access.admins` and `media.admins` | Also change its owner and access            |

- Whoever can read the catalog repo sees the names of restricted assets in it.
- The link to a file in a bucket works for an hour, for anyone who has it.
- Whoever can change `aws/` and `google/` in the catalog repo decides which buckets are media
  stores, and Backstage can often open all of them.

## Troubleshooting

- **Backstage doesn't start:** the log says which setting is wrong.
- **A bucket in the catalog is no store:** the log has its name, and why. It takes some minutes
  after a change on `main`.
- **An asset doesn't show up:** it takes some minutes after a change on `main`. Otherwise, its
  YAML may have a mistake, which the log names.
- **The log says that a store can't be reached:** for a folder, check that the disk is
  mounted and has a file in it, and recreate the container if the disk came later. For a
  bucket, check the region, the endpoint and the key.
- **A file in a bucket doesn't play or show, and the browser's console says that a policy
  blocks it:** its host isn't in `backend.csp`.
- **"Your browser can't play this file":** make a copy that it can play, and add it to the
  asset with the role `proxy`.

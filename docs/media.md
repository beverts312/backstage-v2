# Media assets

Backstage can show and play audio, video and images that are in a bucket or in a folder on
the production machine. This is how to get from there to an asset that plays at `/media`.

```text
bucket or folder ──> scan, every 30 minutes ──> catalog ──> /media
                     writes asset.yaml beside the files
```

A file in a bucket goes from the bucket to the browser, and not through ngrok. A file in a
folder does go through ngrok, so keep big ones in a bucket, or make small copies of them;
see [Thumbnails and proxies](#thumbnails-and-proxies).

You need a bucket or a folder, not both. The names here, such as `acme-media`, are
examples.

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
         "Action": ["s3:GetObject", "s3:PutObject", "s3:AbortMultipartUpload"],
         "Resource": "arn:aws:s3:::acme-media/*"
       }
     ]
   }
   ```

   Wasabi uses the same format, also with `arn:aws`. Backstage never deletes files. If it
   should only read the bucket, leave out `s3:PutObject` and `s3:AbortMultipartUpload`. It
   then can't write YAML there, so leave out `writeTo` in step 2 too.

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
# To only read the bucket, use roles/storage.objectViewer.
gcloud storage buckets add-iam-policy-binding "gs://$bucket" \
  --member="serviceAccount:$account@$project.iam.gserviceaccount.com" \
  --role=roles/storage.objectUser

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
- On Linux, the user with the ID 1000 has to be able to read it, and to write there for the
  YAML.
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
  ingest:
    - id: archive
      store: archive
      layout: folder # one asset for each folder
      defaults:
        owner: group:default/admins # a group or user in the catalog
      writeTo: { type: sidecar }
    - id: nas
      store: nas
      layout: folder
      defaults:
        owner: group:default/admins
      writeTo: { type: sidecar }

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

> [!IMPORTANT]
> Everyone who can sign in sees new assets. To change that, add `access` with `readers`
> under `defaults`; see [Who sees what](#who-sees-what).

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

Put a folder with a file in the bucket or folder, such as

```text
beach-sunrise/
  original.mp4
  thumb.jpg     optional
```

Browsers play MP4 with H.264, WebM, MP3 and M4A. Within 30 minutes, or a little more for a
folder, Backstage writes `beach-sunrise/asset.yaml`, and the asset is at `/media`. A
restart also starts a scan.

To give it a title, tags or another owner, use **Edit** on its page, or change
`asset.yaml`. Later scans keep what you changed. The names of files that Backstage knows,
and all settings of a scan, are in the
[README of the catalog module](../plugins/catalog-backend-module-media/README.md#scanning-a-store).

### Without a scan

An asset can also be a file in the folder `media` of the
[catalog repo](https://github.com/beverts312/catalog). It can have files in several stores,
such as a big original in a bucket and a small copy in a folder:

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
```

It shows once the catalog has read the repo again. **Edit** changes it with a commit to
`main`, for which `GITHUB_TOKEN` in `deploy/.env` has to be able to write to the contents of
the repo.

## Thumbnails and proxies

Originals from a camera often don't play in a browser. The media worker can make a
thumbnail and a small copy, a proxy, of new files:

1. Set up [Temporal](../temporal/README.md#start) and its
   [media worker](../temporal/README.md#media) on the same machine, with the same names of
   stores and the same `MEDIA_FOLDER`.
2. Connect Backstage to it, as in
   [Browse in Backstage](../temporal/README.md#browse-in-backstage).
3. Add this to the scan, and restart Backstage:

   ```yaml
   derive: { thumbnail: true, proxy: true }
   ```

The next scan has them made, and one after that adds them to the asset. A long video can
take hours. If Temporal is down, only this waits.

## Who sees what

Someone who can see an asset can also download all of its files.

| Who                                          | Can                                         |
| -------------------------------------------- | ------------------------------------------- |
| Everyone who can sign in                     | See it, unless it has `spec.access.readers` |
| `spec.access.readers`                        | See it                                      |
| `spec.access.editors`                        | Also change its title, tags and so on       |
| The owner, `spec.access.admins` and `admins` | Also change its owner and access            |

- **Whoever can write to a scanned bucket or folder decides who sees its assets**, as
  `asset.yaml` is there.
- Whoever can read the catalog repo sees the names of restricted assets in it.
- The link to a file in a bucket works for an hour, for anyone who has it.

## Troubleshooting

- **Backstage doesn't start:** the log says which setting is wrong. For a folder that can't
  be written to, fix that or leave out `writeTo`.
- **An asset doesn't show up:** look for the name of its file in the log. A new file in a
  folder has to stay the same for a minute first. For `layout: folder`, files have to be in
  a folder.
- **The log says that a store can't be reached:** for a folder, check that the disk is
  mounted and has a file in it, and recreate the container if the disk came later. For a
  bucket, check the region, the endpoint and the key. The assets stay in the meantime.
- **A file in a bucket doesn't play or show, and the browser's console says that a policy
  blocks it:** its host isn't in `backend.csp`.
- **"Your browser can't play this file":** make a proxy.

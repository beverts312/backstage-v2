# Media assets

Backstage can show and play audio, video and images that are in a bucket or in a folder on
the production machine. This is how to get from there to an asset that plays at `/media`.

An asset is a YAML file that names its media files. You write it in the catalog repo, or
[import a file](#import-a-file-from-a-bucket) from the page of a bucket, and Backstage writes
it. Backstage doesn't look for media files by itself. It makes thumbnails and smaller copies
when you [run a workflow](#workflows) on an asset.

A file in a bucket goes from the bucket to the browser, and not through ngrok. A file in a
folder does go through ngrok, so keep big ones in a bucket.

A place with media files is called a store. You need at least one:

| Store                                                   | Set it up                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------- |
| An S3 or Google Cloud Storage bucket in the catalog     | [On its entity](#a-bucket-in-the-catalog), then [step 3](#3-add-an-asset) |
| A share of a NAS                                        | [In the catalog](#a-nas)                                                  |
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
   for it. Reading is enough, except for the bucket that imported assets go to.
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

### See which buckets are for media

`/media` has a tab **Storage locations**. It shows the [default buckets](#set-it-up), the
buckets with `spec.media`, and every other bucket with this annotation on its entity:

```yaml
metadata:
  annotations:
    media.beverts312.io/related: 'true'
```

The annotation only lists the bucket there. It gives nobody access to it, and doesn't make it a
store.

## A NAS

A share of a NAS can be browsed in Backstage, and its files imported as assets, if it is
mounted to the machine that Backstage runs on:

1. Mount it there, and set `MEDIA_FOLDER`, as for [a folder](#a-folder). In Backstage it is
   then `/media`.
2. Add it to the catalog repo, such as in `entities/nas.yaml`:

   ```yaml
   apiVersion: backstage.io/v1alpha1
   kind: Resource
   metadata:
     name: acme-nas-media
   spec:
     type: filesystem
     owner: group:default/admins
     protocol: smb
     server: resource:default/acme-nas # the entity of the NAS
     mounts:
       - by: component:default/backstage-v2
         path: /media
   ```

It is then at `/media`, in the tab **Storage locations**, with whether Backstage can read it right
now. Storage admins have a tab **Objects** on its page, to browse, download and
[import](#import). Backstage doesn't change or delete files there.

- It needs no entry in `media.stores`. Imported assets have its entity ref as their `store`, such as
  `resource:default/acme-nas-media`.
- `storage.mounts` in `app-config.production.yaml` says which paths Backstage opens, and which
  entity it is itself. **The catalog can't make it open any other folder.**
- Hidden files, `@eaDir` and `#recycle` aren't shown.
- Files on a NAS go through ngrok to the browser. For big videos,
  [make a proxy](#workflows), which goes to a bucket.

## Import a file from a bucket

A storage admin can make an asset of any video, audio file or image in a bucket or
[mounted file system](#a-nas) that is in the catalog. The bucket doesn't need `spec.media`.

### Set it up

Choose a bucket in the catalog for the YAML of imported assets. It can't be public, and
Backstage has to be able to write to it.

1. Do the three steps for all buckets [above](#a-bucket-in-the-catalog), and set who the
   [storage admins](storage-browser.md#who-may) are.
2. Add this to `deploy/local/app-config.local.yaml`, with the name of the bucket's entity, and
   restart Backstage with `./deploy/deploy-local.sh --recreate`:

   ```yaml
   media:
     defaults:
       entityBucket: acme-media
       # For what workflows make. Both are entityBucket if you leave them out.
       thumbnailBucket: acme-media
       proxyBucket: acme-media
   ```

> [!WARNING] > **Whoever can write to the default entity bucket can add assets**, with any file of any
> bucket in the catalog, and decide who sees them. Only let storage admins write to it.

### Import

1. Open the bucket or file system in the catalog, and its tab **Objects**.
2. Choose **Import** beside a file. Only files with an ending such as `.mov`, `.mp3` or `.jpg`
   have it.
3. Check the title, owner and who can view it, and choose **Import**.

Tick **Generate proxy**, **Generate thumbnail** or **Extract metadata** to run those
[workflows](#workflows) on the new asset. They start once the catalog has it, so don't close or
reload Backstage before the dialog says so. They are only there once workflows are set up.

To import many files of a folder, select them and choose **Import selected**. Each becomes an
asset of its own, with a title from its file name. The description, tags, system, owner and who
can view them are the same for all. If some fail, the others are still imported, and you can
try the rest again. Choose **Load more** first if the folder has more files than it shows.

The file stays where it is, and is the `original` of the asset. The YAML goes to a folder of
its own in the default entity bucket, such as `assets/beach-sunrise/asset.yaml`, and the asset
shows in the catalog after some seconds. If there is a `beach-sunrise` already, the new one is
`beach-sunrise-2`.

- **Edit** on the asset's page changes the YAML in the bucket.
- To add a proxy or thumbnail, [run a workflow](#workflows), or change the YAML yourself. Its `store` can be the name of a
  store, or the entity ref of a bucket, such as `resource:default/raw-footage`. The catalog
  looks for changes every 5 minutes.
- To remove an asset, delete its `asset.yaml`. The media file isn't deleted with it.
- **If you move or delete the media file, the asset doesn't play any more.**
- People can read the files of a public bucket without Backstage, so an asset of one can only
  be for everyone.

## Media of a place or person

The pages of places, contacts and other people have a card **Media**, with the photos, videos and
audio that are related to them. There are three ways to add some:

- On that page, choose **Add** in the card, and tick assets.
- At `/media`, tick assets and choose **Relate to**.
- Choose what an asset is **Related to** when you edit or import it. In YAML, that is:

  ```yaml
  spec:
    relatedTo: [place:default/house, user:contacts/jane-example]
  ```

You have to be able to edit an asset for that. To undo it, **Edit** the asset.

> [!IMPORTANT]
> Everyone who can see an asset sees the refs of what it is related to, such as
> `user:contacts/jane-example`, also if they can't see that contact.

## Workflows

The page of an asset has a card **Workflows** for those who may edit it:

| Workflow           | For                     | Does                                                                                                   |
| ------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------ |
| Generate proxy     | Images and video        | Makes `proxy.jpg` (at most 2048 pixels) or `proxy.mp4` (H.264, at most 1280 pixels)                    |
| Generate thumbnail | Images and video        | Makes `thumbnail.jpg` (at most 640 pixels)                                                             |
| Extract metadata   | Images, video and audio | Adds the size, length, codec, camera, location and so on to the YAML, for the page and to search by it |

They start only when someone chooses **Run**, there, [on import](#import), or for
several assets at once: tick them at `/media`, and choose **Run workflow**. Each asset gets a run of
its own. The files go to `assets/<name>/` in
`media.defaults.proxyBucket` and `thumbnailBucket`, and into the YAML of the asset. To run one
again replaces only what it made before.

> [!IMPORTANT]
> Extract metadata adds where a photo or video was taken, if the file says so. Everyone who
> can see the asset sees that. The copies don't have it, but the original does.

The tab **Workflow runs** of `/media` has the latest runs for all assets that you may edit, also
those that others started. An asset's own page has a tab **Workflow history** with every run on it,
for those who may edit it.

Backstage saves how each run ended, so the history stays when Temporal forgets a run. It can't
have runs that Temporal forgot before Backstage saved that. If an asset is deleted and a new
one gets its name, the new one also shows the old runs.

- HEIC and AVIF work. Of DNG there is only metadata, and SVG has no workflows.
- An asset has to be in the namespace `default`, and its YAML where Backstage can change it.

### Set them up

1. Set up [Temporal](../temporal/README.md) and its [media worker](../temporal/README.md#media-worker).
2. Set [`media.defaults`](#set-it-up), if you haven't yet.
3. Files over 100 MB, such as proxies of long videos, need a higher limit. This is also the
   limit for uploads in the storage browser:

   ```yaml
   storage:
     maxUploadBytes: 5000000000 # 5 GB
   ```

### Limit them, and add your own

In `media.workflows`, by ID. The ones above are `proxy`, `thumbnail` and `metadata`:

```yaml
media:
  workflows:
    proxy:
      allow: [group:default/admins] # users and groups
    thumbnail:
      enabled: false
    transcribe:
      title: Transcribe
      description: Writes down what is said.
      workflowType: transcribeWorkflow
      taskQueue: my-queue
      allow: [user:default/jane, group:default/studio]
      filter:
        spec.type: { $in: [video, audio] }
        spec.files:
          $contains: { role: original, mimeType: video/quicktime }
```

[media-backend](../plugins/media-backend/README.md#workflows) has all settings, and what your own
worker can do.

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
  the store, so without the `path` in `spec.media`. It can also be the entity ref of a bucket,
  such as `resource:default/raw-footage`, and then `path` starts at the bucket.
- The page plays the first file that the browser can: the `proxy`, then the `original`. At
  `/media`, an asset without a `thumbnail` has an icon.
- [media-common](../plugins/media-common/README.md#fields) lists every field.

> [!IMPORTANT]
> Everyone who can sign in sees an asset, unless it has `access` with `readers`; see
> [Who sees what](#who-sees-what).

It shows at `/media` once the catalog has read the repo again. **Edit** on its page changes it
with a commit to `main`. For that, `GITHUB_TOKEN` in `deploy/.env` has to be able to write to
the contents of the repo.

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

- **There is no card Workflows:** you may not edit the asset, no workflow is for it, or
  `temporal.connections` isn't set.
- **A workflow keeps waiting for a worker:** the media worker isn't running, or uses another
  Temporal or task queue. See `docker compose logs media-worker` in `temporal/`.

- **Backstage doesn't start:** the log says which setting is wrong.
- **A bucket in the catalog is no store:** the log has its name, and why. It takes some minutes
  after a change on `main`.
- **There is no Import:** you aren't in `global.storage.admin`, or the file has no ending that
  Backstage knows. Reload the page after a change, as the app asks once.
- **"This can't be imported":** the message says what is missing. A bucket has to come from
  `media.buckets.locations`, which is `aws/` and `google/` in the catalog repo.
- **An asset doesn't show up:** it takes some minutes after a change on `main`. Otherwise, its
  YAML may have a mistake, which the log names.
- **The log says that a store can't be reached:** for a folder, check that the disk is
  mounted and has a file in it, and recreate the container if the disk came later. For a
  bucket, check the region, the endpoint and the key.
- **A file in a bucket doesn't play or show, and the browser's console says that a policy
  blocks it:** its host isn't in `backend.csp`.
- **"Your browser can't play this file":** make a copy that it can play, and add it to the
  asset with the role `proxy`.

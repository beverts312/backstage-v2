# Storage locations

A storage location is a bucket or folder with media files. An asset names one as the `store` of each
file. The names here, such as `acme-media`, are examples.

## Choose a type

| Type                                                          | Where you add it                              | What assets call it                                       | Can import from it |
| ------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------- | ------------------ |
| [Amazon S3 or Google Cloud Storage](#a-bucket-in-the-catalog) | On the bucket's entity in the catalog         | Its `spec.media.store`, or its entity ref                 | Yes                |
| [A NAS or other file system](#a-nas-or-other-file-system)     | On its entity in the catalog, and a mount     | Its entity ref, such as `resource:default/acme-nas-media` | Yes                |
| [Wasabi, or a bucket not in the catalog](#in-the-app-config)  | `media.stores` in the app config              | Its `name` there                                          | No                 |
| [A folder](#in-the-app-config)                                | `media.stores` in the app config, and a mount | Its `name` there                                          | No                 |

Prefer the catalog if you can: it needs no restart for each new bucket, and you can import files.

Files in a bucket go straight from there to the browser. Files on a NAS or in a folder go through
Backstage, and in production through ngrok, so keep big ones in a bucket or
[make a proxy](workflows.md).

Those that you can import from can also be [scanned](index.md#find-files-to-import) for files without an asset.

## Fields and annotations

These go on the entity of a bucket or file system in the catalog:

| On the entity                                    | For          | What it does                                                                  |
| ------------------------------------------------ | ------------ | ----------------------------------------------------------------------------- |
| `spec.media.store`                               | Buckets      | Makes the bucket a store, with this name in assets. Only `a-z`, `0-9` and `-` |
| `spec.media.path`                                | Buckets      | Optional. Makes only this folder the store. Needs `spec.media.store`          |
| `spec.media.workflows`, `thumbnails`, `proxies`  | Both         | [Settings for workflows](#settings-for-workflows). They don't need a store    |
| Annotation `media.beverts312.io/related: 'true'` | Buckets      | Lists the bucket at `/media`, in the tab **Storage locations**. Nothing else  |
| `spec.mounts`                                    | File systems | Says that Backstage mounts it, and where                                      |

**The annotation is only a label.** It gives nobody access, and doesn't make the bucket a store. Use it
for a bucket that you import from, but that has no `spec.media`:

```yaml
metadata:
  annotations:
    media.beverts312.io/related: 'true' # in quotes
```

The tab also lists the [default buckets](#default-buckets), buckets with `spec.media` and mounted file
systems, without the annotation. Stores in the app config are only in its overview of **Media files**, with
how much the assets have in each location and about what that costs.

## A bucket in the catalog

This is for an S3 or Google Cloud Storage bucket with an entity in the
[catalog repo](https://github.com/beverts312/catalog), under `aws/` or `google/`. Those folders are
in `media.buckets.locations`; buckets from elsewhere don't count.

1. Once for all buckets, [give Backstage access](#authentication) and
   [let browsers load the files](#let-browsers-load-the-files).
2. Add `media` to the bucket's entity:

   ```yaml
   spec:
     type: bucket
     # …
     media:
       store: raw
       path: films # optional
   ```

For a new bucket, the template **New bucket** under Create can do step 2: tick "Use it for media assets"
and give it a store name.

Once that is on `main` and the catalog has read it, the log says `Media stores from the catalog: raw`.

- **You can skip step 2.** Every bucket from those folders can be imported from, and be a `store` by its
  entity ref, such as `resource:default/raw-footage`. `path` in an asset then starts at the bucket, and
  not at `spec.media.path`.
- A public bucket can't have `spec.media.store`. It works by its entity ref, but its assets can only be for
  everyone, as people can read the files without Backstage.
- The importer and Terraform don't touch `media`.
- If you take `media` or the bucket out, its assets stay in the catalog, but their files don't load.

[media-node](../../plugins/media-node/README.md#buckets-in-the-catalog) has the details.

## A NAS or other file system

1. Mount it to the machine that Backstage runs on, and
   [set `MEDIA_FOLDER`](#mount-a-folder). In Backstage it is then `/media`.
2. Add it to the catalog repo, such as in `entities/nas.yaml`:

   ```yaml
   apiVersion: backstage.io/v1alpha1
   kind: Resource
   metadata:
     name: acme-nas-media
   spec:
     type: filesystem
     owner: group:default/admins
     protocol: smb # or nfs
     server: resource:default/acme-nas # the entity of the NAS
     mounts:
       - by: component:default/backstage-v2 # this Backstage
         path: /media
   ```

`/media` then lists it in the tab **Storage locations**, with whether Backstage can read it right now.

- `by` and `path` have to match [`storage.mounts`](../../plugins/storage-node/README.md#configuration),
  which is in `app-config.production.yaml`. **The catalog can't make Backstage open any other folder.**
- Backstage doesn't change or delete files there. It only adds some if someone
  [exports Ring recordings](../../plugins/ring/README.md#export-recordings) to it.
- Hidden files, `@eaDir` and `#recycle` aren't shown.
- For [settings for workflows](#settings-for-workflows), its entity has to be from `media.buckets.locations`. That of
  a NAS is often elsewhere.

## In the app config

Use this for Wasabi and other services like S3, for buckets that aren't in the catalog, and for a folder:

```yaml
s3:
  buckets:
    - name: acme-media
      region: eu-central-1
      endpoint: https://s3.eu-central-1.wasabisys.com # leave it out for Amazon S3
      credentials:
        accessKeyId: ${MEDIA_ACCESS_KEY_ID}
        secretAccessKey: ${MEDIA_SECRET_ACCESS_KEY}

gcs:
  credentials:
    $file: ./media-gcs.json # next to this file, in deploy/local
  buckets:
    - name: acme-media-gcs

media:
  stores:
    - { name: archive, type: s3, bucket: acme-media }
    - { name: cloud, type: gcs, bucket: acme-media-gcs }
    - { name: nas, type: file, root: /media } # see "Mount a folder"
```

Leave out what you don't use. After a restart, the log says `Media stores enabled`, with their names.

- A store can't have the name of another one. To move a bucket to the catalog, take it out here and use
  the same name in `spec.media`.
- With [entities from a bucket](../bucket-catalog.md), `gcs.buckets` needs that bucket too, and the
  account of `gcs.credentials` needs access to both.

[media-node](../../plugins/media-node/README.md#configuration) has the details.

### Mount a folder

For a NAS or a folder, put its full path in `deploy/.env`. In Backstage it is `/media`:

```sh
MEDIA_FOLDER=/Volumes/media
```

For a second one, set `MEDIA_FOLDER_DOS`. In Backstage it is `/media-dos`.

- Docker needs access to it. In Docker Desktop, that is under Settings → Resources → File sharing.
- On Linux, the user with the ID 1000 has to be able to read it.
- Put at least one file in it. **An empty folder counts as a disk that isn't mounted.**

## Authentication

Backstage signs in to each location by itself, and not as the person who looks at a file. Follow the
page for your type:

| Type                                   | Credentials                                         | How to set them up                                                                                                                  |
| -------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| S3 bucket in the catalog               | `storage.aws`                                       | [Setting up AWS](../storage-browser.md#setting-up-aws), then [Turning it on](../storage-browser.md#turning-it-on)                   |
| Google Cloud bucket in the catalog     | `storage.google`                                    | [Setting up Google Cloud](../storage-browser.md#setting-up-google-cloud), then [Turning it on](../storage-browser.md#turning-it-on) |
| Wasabi, or S3 in the app config        | `s3.buckets[].credentials`, or those of the AWS SDK | [s3-node](../../plugins/s3-node/README.md#permissions-for-a-bucket)                                                                 |
| Google Cloud Storage in the app config | `gcs.credentials`, or those of the environment      | [gcs-node](../../plugins/gcs-node/README.md#permissions-for-a-bucket)                                                               |
| A NAS or folder                        | None in Backstage                                   | Sign in to the NAS where you [mount it](#mount-a-folder)                                                                            |

Reading is enough, except for the default buckets and [those for thumbnails and proxies](#settings-for-workflows),
which Backstage also writes to. All settings of
`storage` are in [storage-node](../../plugins/storage-node/README.md#configuration).

This is only about Backstage itself. [Permissions](permissions.md) has what people can do.

## Let browsers load the files

Browsers only load media from hosts that the app allows. Add those of your buckets, also of those that only
have thumbnails or proxies. A NAS or folder
needs none:

```yaml
backend:
  csp:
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

| Buckets                      | Host                                         |
| ---------------------------- | -------------------------------------------- |
| Google Cloud Storage         | `https://storage.googleapis.com`             |
| Amazon S3, all in one region | `https://*.s3.<region>.amazonaws.com`        |
| Wasabi                       | `https://<bucket>.s3.<region>.wasabisys.com` |

The buckets need no CORS settings.

## Default buckets

Backstage writes to these: the YAML of [imported assets](index.md#import-files) and new [collections](index.md#collections), and what
[workflows](workflows.md) make. Each is the name of a bucket's entity in the catalog:

```yaml
media:
  defaults:
    entityBucket: acme-media
    thumbnailBucket: acme-media # entityBucket if you leave it out
    proxyBucket: acme-media # entityBucket if you leave it out
```

`entityBucket` can't be public, and Backstage needs to be able to write to all of them.

> **Whoever can write to `entityBucket` can add assets and collections**, with any file of any storage location, and
> decide who sees them. Only let storage admins write to it.

## Settings for workflows

A bucket or file system in the catalog can say which [workflows](workflows.md) run by themselves on files that are
imported from it, and where thumbnails and proxies of its files go. All of it is optional:

```yaml
spec:
  type: bucket # or filesystem
  # …
  media:
    workflows:
      metadata: { automatic: false }
    thumbnails: { bucket: acme-previews, path: thumbs }
    proxies: { bucket: acme-proxies }
```

| Setting                                              | The first one that is set counts                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Whether a workflow runs by itself                    | The storage location, `media.workflows.<id>.automatic`, no                                            |
| Where thumbnails go                                  | `thumbnails` of the storage location, `media.defaults.thumbnailBucket`, `media.defaults.entityBucket` |
| Where proxies and other files that workflows make go | `proxies` of the storage location, `media.defaults.proxyBucket`, `media.defaults.entityBucket`        |

- **They only count on entities from `media.buckets.locations`**, as they decide where files go. For a NAS, add its
  file there. That is a list, so name all of them:

  ```yaml
  media:
    buckets:
      locations:
        - https://github.com/acme/catalog/tree/main/aws/
        - https://github.com/acme/catalog/tree/main/google/
        - https://github.com/acme/catalog/tree/main/entities/nas.yaml
  ```

- The storage location is that of the file with the role `original`. `thumbnails` and `proxies` count for every run,
  also those that people start.
- Each output bucket has to be in the catalog and from `media.buckets.locations` too. Backstage has to be
  [able to write to it](#authentication), and browsers
  [to load from it](#let-browsers-load-the-files). It can't be a file system. If it is public, runs for
  assets that only some may view fail.
- Files go to `assets/<name>/` there, in the folder `path` if there is one. To change a place moves nothing:
  earlier files stay where they are until you run the workflow again.
- **If the output bucket can't be used, the run fails and says why.** Nothing goes to the default bucket instead.
- **A mistake in the setting of a workflow turns it off** for that location. The log names it.
- A store in `media.stores` can have `thumbnails` and `proxies` too. Files can't be imported from there, so
  nothing runs by itself.

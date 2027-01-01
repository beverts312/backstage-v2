# @beverts312/backstage-plugin-media-node

A node library for backend plugins that use the files of
[media assets](../media-common/README.md). It gives a plugin a service,
`mediaStoresServiceRef`, for the stores in the app config and in the catalog. A store is a
bucket in S3, Wasabi or Google Cloud Storage, or a folder that is mounted to the backend.
They all work the same.

To serve files to browsers, use [media-backend](../media-backend/README.md).

## Using it

```ts
import { mediaStoresServiceRef } from '@beverts312/backstage-plugin-media-node';

env.registerInit({
  deps: { stores: mediaStoresServiceRef },
  async init({ stores }) {
    const store = await stores.store('nas'); // the `store` of a file of an asset
    const info = await store.head('2026/clip.mp4');
    const stream = await store.read('2026/clip.mp4', {
      range: { start: 0, end: 99 },
    });
  },
});
```

| Method          |                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `head`          | The size, ETag and time of a file, or `undefined` if there is none.                                             |
| `read`          | A stream of a file, or of a range of it.                                                                        |
| `list`          | One folder level, or everything with `recursive`. In pages, sorted by path.                                     |
| `put`           | Writes or replaces a file. If it fails halfway, the store stays as it was.                                      |
| `checkWritable` | Fails if a folder is mounted read-only. A bucket only shows that on the first write.                            |
| `signedReadUrl` | A URL to read a file straight from the bucket. **A folder doesn't have this method**, so stream the file there. |

- To change a file without losing someone else's change, give `put` the `ifMatch` of the
  version that you read, or `null` for a new file. If it has changed, you get a
  `ConflictError`. In a folder, that is
  sure for changes by the same backend only. New files are safe from other programs too,
  if the disk has hard links.
- **There are no access checks here.** A plugin has to check that the user may see the
  asset before it gives them a file or a signed URL.
- A path can't be empty or have `.`, `..` or empty parts, a control character or a
  backslash. Such a path is an `InputError`. `list` leaves out files with such a name.
- A missing file is a `NotFoundError`, and so is a store that there isn't.
- `store`, `listStores` and `listFilesystems` may ask the catalog. While Backstage starts, they can
  reject with a `ServiceUnavailableError`, but not for a store in `media.stores`.
- Errors of the file system can have the path of the folder in them, so don't pass them
  on to users.

For tests, give `createMediaStoresService` the in-memory services of
[s3-node](../s3-node/README.md) and [gcs-node](../gcs-node/README.md).

## Configuration

```yaml
media:
  stores:
    - name: archive # what assets call it
      type: s3 # for Wasabi too
      bucket: acme-media # has to be in s3.buckets
    - name: cloud
      type: gcs
      bucket: acme-media-gcs # has to be in gcs.buckets
    - name: nas
      type: file
      root: /media/nas # an absolute path
      # thumbnails and proxies are optional; see "Settings of a bucket or file system"
      thumbnails: { bucket: acme-previews, path: nas }
```

[Storage locations](../../docs/media/storage-locations.md#authentication) has the permissions that a
bucket needs. Region, endpoint, keys and `prefix` of a bucket are in
[`s3.buckets`](../s3-node/README.md#configuration) or
[`gcs.buckets`](../gcs-node/README.md#configuration). `maxBytes` and
`allowedContentTypes` there also apply to writes to the store.

A bad config stops the backend from starting, if it has a plugin that uses the stores.
So does a bucket with `http` other than `none`, as people could then read its files
without access to the asset.

**Assets refer to a store by its name**, or to a bucket in the catalog by its entity ref, so to rename one, change the assets too.

### Buckets in the catalog

An S3 or Google Cloud Storage bucket that is in the catalog, as a
[cloud resource](../cloud-resources/docs/field-reference.md), can be a store without being in
the app config. Say from where such entities may come:

```yaml
media:
  buckets:
    locations:
      # A folder ends in a slash, and a URL names its branch.
      - https://github.com/acme/catalog/tree/main/google/
```

and add `spec.media` to the bucket:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: acme-raw-footage
spec:
  type: bucket
  owner: group:default/studio
  vendor: google # or aws, which also needs an account with an accountId
  externalId: acme-raw-footage
  media:
    store: raw # what assets call it
    path: films # only this folder. The whole bucket if you leave it out
```

| Field       | What it is                                                                        |
| ----------- | --------------------------------------------------------------------------------- |
| `store`     | The name of the store, with only a-z, 0-9 and -                                   |
| `path`      | The folder that is the store. Assets can't name files outside it. Needs a `store` |
| `workflows` | [Settings for its files](#settings-of-a-bucket-or-file-system)                    |

The backend opens these buckets with the credentials in `storage`, as the
[storage browser](../../docs/storage-browser.md) does. Changes count within a minute, once the
catalog has read them. No restart is needed.

> [!WARNING]
> Those credentials can often open every bucket. **Whoever can change the files in
> `locations` can have the files of any of them shown as media assets**, so only list places
> where someone reviews changes. A bucket from elsewhere is ignored, and the log says so.

- These are no stores, and the log says why: a bucket with `publicAccess: true` or with `http`
  in the app config, one with a mistake in `spec.media`, and any with a name that another
  store has.
- If the catalog can't be reached, the stores stay as they were.
- Wasabi and other S3-compatible stores have to be in the app config.
- Writes are limited by `storage.maxUploadBytes`.

**Every bucket from `locations` can be used without `spec.media` too**, by its entity ref, such
as `resource:default/acme-raw-footage`. That is always the whole bucket. `listStores` leaves
these out. A public bucket can be used like this, and has `isPublic: true`: its files can be
read without access to the asset.

### File systems in the catalog

A file system in the catalog that is in
[`storage.mounts`](../storage-node/README.md#configuration) is a store by its entity ref, such as
`resource:default/acme-nas-media`. It needs no entry in `media.stores` or
`media.buckets.locations`. `listFilesystems` gives their refs, and `listStores` leaves them out.

### Settings of a bucket or file system

`spec.media` can also say which workflows run [by themselves](../media-backend/README.md#automatic-workflows)
on files that are imported from there. It needs no `store`:

```yaml
spec:
  type: filesystem # or bucket
  media:
    workflows:
      metadata: { automatic: false }
    thumbnails: { bucket: acme-previews, path: thumbs }
    proxies: { bucket: acme-proxies }
```

`thumbnails` and `proxies` say where workflows put what they make of these files. `proxies` is for all that
isn't a thumbnail. Each has the `bucket`, as in [`media.defaults`](#default-buckets), and maybe a folder in it
as `path`. Files go to `<path>/assets/<name>/`. A store in `media.stores` can have these two as well.

All of this goes before the app config. It can't turn on what has `enabled: false` there. `getSettings`
gives it, by entity ref or store name.

- **The entity has to be from `media.buckets.locations`**, also that of a file system, which doesn't need it
  otherwise. If not, the settings are ignored, and the log says so.
- **A mistake turns the workflow off** for that location, and the log says so. If it isn't clear which
  one it is about, such as with a typo in `workflows`, none runs by itself there. An ID that there
  isn't is only logged.
- **A mistake in `thumbnails` or `proxies`, or a bucket that can't be used, fails the run**, and the run says
  why. Files never go to the default bucket instead. They can't go to a file system.

### Default buckets

```yaml
media:
  defaults:
    entityBucket: acme-media
    thumbnailBucket: acme-media # entityBucket if you leave it out
    proxyBucket: acme-media # entityBucket if you leave it out
```

Each is the entity ref of a bucket from `media.buckets.locations`, and `acme-media` is short for
`resource:default/acme-media`. `readMediaDefaults` reads them.

| Setting           | What goes there                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entityBucket`    | The YAML of [imported assets](../media-backend/README.md#importing-files) and new [collections](../media-backend/README.md#collections). Not public |
| `thumbnailBucket` | Thumbnails that [workflows](../media-backend/README.md#workflows) make                                                                              |
| `proxyBucket`     | Proxies and other files that workflows make                                                                                                         |

> [!WARNING] > **Whoever can write to `entityBucket` can add assets and collections**, with any file in any store or bucket,
> and set their owner and access.

### Folders

- **An empty or missing root is an error**, and not an empty store. A disk that isn't
  mounted often leaves an empty folder, and files would seem to be deleted, or be
  written to the wrong disk. The store works again by itself once the disk is back. To
  start a new store, put any file in it, such as `.keep`.
- **Symlinks below the root are ignored**, also if they stay inside it. The root itself
  can be a symlink.
- The ETag comes from the size and the time of a change. A tool that changes a file but
  keeps both isn't noticed.
- A file is first written under a name that ends in `.media-store-tmp`. Lists leave
  those out. If the backend stops during a write, one can stay behind, and can be
  deleted.

# @beverts312/backstage-plugin-media-node

A node library for backend plugins that use the files of
[media assets](../media-common/README.md). It gives a plugin a service,
`mediaStoresServiceRef`, for the stores listed in the app config. A store is a bucket
in S3, Wasabi or Google Cloud Storage, or a folder that is mounted to the backend.
They all work the same.

To serve files to browsers, use [media-backend](../media-backend/README.md).

## Using it

```ts
import { mediaStoresServiceRef } from '@beverts312/backstage-plugin-media-node';

env.registerInit({
  deps: { stores: mediaStoresServiceRef },
  async init({ stores }) {
    const store = stores.store('nas'); // the `store` of a file of an asset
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
- A missing file is a `NotFoundError`, and so is a store that isn't configured.
- Errors of the file system can have the path of the folder in them, so don't pass them
  on to users.

`MediaDeriver` has thumbnails and proxies made by the
[media worker](../../temporal/README.md#media), for scans with `derive`. It doesn't check
access either.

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
```

[Media assets](../../docs/media.md#1-give-access-to-the-files) has the permissions that a
bucket needs. Region, endpoint, keys and `prefix` of a bucket are in
[`s3.buckets`](../s3-node/README.md#configuration) or
[`gcs.buckets`](../gcs-node/README.md#configuration). `maxBytes` and
`allowedContentTypes` there also apply to writes to the store.

A bad config stops the backend from starting, if it has a plugin that uses the stores.
So does a bucket with `http` other than `none`, as people could then read its files
without access to the asset.

**Assets refer to a store by its name**, so to rename one, change the assets too.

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

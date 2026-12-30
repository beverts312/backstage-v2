# Media assets

Backstage can show and play your audio, video and images, wherever the files are: in a bucket,
on a NAS or in a folder. The files stay where they are.

- **Storage location:** a place with media files. See [Storage locations](storage-locations.md).
- **Asset:** an entity in the catalog, of the kind `MediaAsset`, that names one or more files, such
  as an original, a smaller copy to play and a thumbnail.

Backstage doesn't look for media files by itself. A file shows at `/media` once there is an asset
for it.

## What it can do

| You can                                                      | More about it                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Browse, search and filter assets at `/media`, and play them  | [media](../../plugins/media/README.md#browse)                            |
| Import files from a bucket or NAS, one or many at a time     | [Import files](#import-files)                                            |
| Edit an asset on its page                                    | [media](../../plugins/media/README.md#editing-an-asset)                  |
| Show media on the pages of places and people                 | [media](../../plugins/media/README.md#media-of-places-and-people)        |
| Make smaller copies and thumbnails, and read camera metadata | [Workflows](workflows.md)                                                |
| Limit who can view, edit and manage each asset               | [Permissions](permissions.md)                                            |
| Import files from another plugin                             | [media](../../plugins/media/README.md#from-another-plugin), for its hook |

If something doesn't work, see [Troubleshooting](troubleshooting.md).

## The plugins

Each has its own installation and settings:

| Plugin                                                                                                        | What it does                                                               | Needed for             |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------- |
| [media](../../plugins/media/README.md)                                                                        | The page `/media`, and the cards on assets                                 | Everything             |
| [media-backend](../../plugins/media-backend/README.md)                                                        | Serves files, changes and imports assets, runs workflows                   | Everything             |
| [catalog-backend-module-media](../../plugins/catalog-backend-module-media/README.md)                          | Adds the kind `MediaAsset` to the catalog                                  | Everything             |
| [media-node](../../plugins/media-node/README.md)                                                              | Opens the storage locations. Has their settings                            | Comes with the backend |
| [media-common](../../plugins/media-common/README.md)                                                          | Has [every field](../../plugins/media-common/README.md#fields) of an asset | Comes with the others  |
| [permission-backend-module-app-policy](../../plugins/permission-backend-module-app-policy/README.md)          | Enforces who can do what                                                   | Restricted assets      |
| [storage](../../plugins/storage/README.md), [storage-backend](../../plugins/storage-backend/README.md)        | The tab **Objects** of buckets and file systems                            | Importing files        |
| [temporal-node](../../plugins/temporal-node/README.md), [media worker](../../temporal/README.md#media-worker) | Connects to Temporal, and does the work                                    | Workflows              |

## Set it up

All of these plugins are in this app already. What is left is to configure them:

1. [Add a storage location](storage-locations.md#choose-a-type), and let Backstage and
   [browsers](storage-locations.md#let-browsers-load-the-files) read it.
2. To import files, choose the [default buckets](storage-locations.md#default-buckets) and the
   [storage admins](permissions.md#who-can-import).
3. To run workflows, [set up Temporal and the worker](workflows.md#set-them-up).
4. [Import a file](#import-files), or [write an asset](#write-an-asset) yourself.

In production, settings go in `deploy/local/app-config.local.yaml`, and secrets in `deploy/.env`.
Name each config file that you use there:

```sh
BACKSTAGE_EXTRA_ARGS=--config app-config.storage.yaml --config local/app-config.local.yaml
```

Then restart Backstage with `./deploy/deploy-local.sh --recreate`. **A list in a later file replaces
the same list in earlier ones.** [Deployment](../deployment.md#configuration) has the rest.

## Import files

This takes a [default entity bucket](storage-locations.md#default-buckets), and a
[storage admin](permissions.md#who-can-import).

1. Open the bucket or file system in the catalog, and its tab **Objects**.
2. Choose **Import** beside a file. Only files with an ending such as `.mov`, `.mp3` or `.jpg`
   have it.
3. Check the title, owner and who can view it. You can also tick [workflows](workflows.md) to run on
   the new asset.
4. Choose **Import**. With workflows, don't close or reload Backstage before the dialog says that
   you can.

To import many files of a folder, select them and choose **Import selected**. Each becomes an asset
with a title from its file name, and they share the rest. Choose **Load more** first if the folder has
more files than it shows. If some fail, the others are still imported, and you can try the rest again.

The asset shows in the catalog after some seconds. Its YAML goes to a folder of its own in the default
entity bucket, such as `assets/beach-sunrise/asset.yaml`. If that name is taken, the new one gets a
random ending, such as `beach-sunrise-3f9a1c07`. **Importing a file twice makes two assets.**

- **Edit** on the asset's page changes that YAML. If you change it in the bucket yourself, the catalog
  sees it within 5 minutes.
- To remove an asset, delete its `asset.yaml`. The media file stays.
- **If you move or delete the media file, the asset doesn't play any more.**

## Write an asset

Instead of importing a file, you can add a YAML file to the folder `media` of the
[catalog repo](https://github.com/beverts312/catalog). The files of an asset can be in different
storage locations:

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
      store: resource:default/acme-nas-media
      path: beach-sunrise/original.mov
      mimeType: video/quicktime
    - role: proxy
      store: raw
      path: beach-sunrise/proxy.mp4
      mimeType: video/mp4
    - role: thumbnail
      store: raw
      path: beach-sunrise/thumb.jpg
      mimeType: image/jpeg
```

- `store` is [what assets call the storage location](storage-locations.md#choose-a-type), and `path`
  starts there.
- The page plays the first file that the browser can: the `proxy`, then the `mezzanine`, then the
  `original`. Browsers play MP4 with H.264, WebM, MP3 and M4A.
- An asset without a `thumbnail` has an icon at `/media`.
- **Everyone who can sign in sees it, unless it has `spec.access.readers`**; see
  [Permissions](permissions.md#who-can-do-what-with-an-asset).

It shows at `/media` once the catalog has read the repo again. To change it with **Edit** on its page,
which commits to `main`, `GITHUB_TOKEN` in `deploy/.env` has to be able to write to the contents of the
repo.

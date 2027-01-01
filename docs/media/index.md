# Media assets

Backstage can show and play your audio, video and images, wherever the files are: in a bucket,
on a NAS or in a folder. The files stay where they are.

- **Storage location:** a place with media files. See [Storage locations](storage-locations.md).
- **Asset:** an entity in the catalog, of the kind `MediaAsset`, that names one or more files, such
  as an original, a smaller copy to play and a thumbnail.
- **Collection:** assets that belong together, such as an album or a project, with a page of its own.
  See [Collections](#collections).

A file shows at `/media` once there is an asset for it. Backstage only looks for others when you
[scan a storage location](#find-files-to-import).

## What it can do

| You can                                                      | More about it                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Browse, search and filter assets at `/media`, and play them  | [media](../../plugins/media/README.md#browse)                            |
| Import files from a bucket or NAS, one or many at a time     | [Import files](#import-files)                                            |
| Find media files that no asset has yet                       | [Find files to import](#find-files-to-import)                            |
| Edit an asset on its page                                    | [media](../../plugins/media/README.md#editing-an-asset)                  |
| Group assets into collections                                | [Collections](#collections)                                              |
| Show media on the pages of places and people                 | [media](../../plugins/media/README.md#media-of-places-and-people)        |
| Make smaller copies and thumbnails, and read camera metadata | [Workflows](workflows.md)                                                |
| See where photos and videos were taken, and correct that     | [Locations and maps](maps.md)                                            |
| Limit who can view, edit and manage each asset               | [Permissions](permissions.md)                                            |
| Import files from another plugin                             | [media](../../plugins/media/README.md#from-another-plugin), for its hook |

If something doesn't work, see [Troubleshooting](troubleshooting.md).

## The plugins

Each has its own installation and settings:

| Plugin                                                                                                        | What it does                                                               | Needed for             |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------- |
| [media](../../plugins/media/README.md)                                                                        | The page `/media`, and the cards on assets                                 | Everything             |
| [media-backend](../../plugins/media-backend/README.md)                                                        | Serves files, changes and imports assets, runs workflows                   | Everything             |
| [catalog-backend-module-media](../../plugins/catalog-backend-module-media/README.md)                          | Adds the kinds `MediaAsset` and `MediaCollection` to the catalog           | Everything             |
| [media-node](../../plugins/media-node/README.md)                                                              | Opens the storage locations. Has their settings                            | Comes with the backend |
| [media-common](../../plugins/media-common/README.md)                                                          | Has [every field](../../plugins/media-common/README.md#fields) of an asset | Comes with the others  |
| [media-react](../../plugins/media-react/README.md)                                                            | Shows cards and thumbnails in other plugins, such as maps                  | Comes with the others  |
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
Then restart Backstage with `./deploy/deploy-local.sh --recreate`. **A list in a later file replaces
the same list in earlier ones.** [Deployment](../deployment.md#configuration) has the rest.

## Import files

This takes a [default entity bucket](storage-locations.md#default-buckets), and a
[storage admin](permissions.md#who-can-import).

1. Open the bucket or file system in the catalog, and its tab **Objects**.
2. Choose **Import** beside a file. Only files with an ending such as `.mov`, `.mp3` or `.jpg`
   have it.
3. Check the title, owner and who can view it. The dialog lists the [workflows](workflows.md) that
   [run automatically](workflows.md#run-them-automatically). You can tick others to run on the new asset.
4. Choose **Import**. If you ticked any, don't close or reload Backstage before the dialog says that
   you can. Automatic ones don't need it.

To import many files of a folder, select them and choose **Import selected**. Each becomes an asset
with a title from its file name, and they share the rest. Choose **Load more** first if the folder has
more files than it shows. If some fail, the others are still imported, and you can try the rest again.

The asset shows in the catalog after some seconds. Its YAML goes to a folder of its own in the default
entity bucket, such as `assets/beach-sunrise/asset.yaml`. If that name is taken, the new one gets a
random ending, such as `beach-sunrise-3f9a1c07`. **Importing a file twice makes two assets**; a
[scan](#find-files-to-import) only shows files that have none.

- **Edit** on the asset's page changes that YAML. If you change it in the bucket yourself, the catalog
  sees it within 5 minutes.
- To remove an asset, delete its `asset.yaml`. The media file stays.
- **If you move or delete the media file, the asset doesn't play any more.**

## Find files to import

A scan lists the videos, audio files and images that no asset has yet, so you don't have to go through the
folders. It takes the same as [importing](#import-files).

1. At `/media`, open the tab **Storage locations** and choose **Scan** beside a bucket or file system. For
   only one folder, open it in the tab **Objects** of the bucket and choose **Scan for media**.
2. Tick the files that you want, and choose **Import selected**. You needn't wait for the scan to end.

You can leave the page. The tab **Scans** has the scans of the last 30 days. Files that you don't import show up again in
the next scan. A scan of a large bucket makes many list requests, which cost a little.

## Collections

A collection groups assets, such as those of a trip or a project. An asset can be in many.

**To make one,** open the tab **Collections** at `/media` and choose **New collection**. This takes a
[default entity bucket](storage-locations.md#default-buckets), and a
[storage admin or media admin](permissions.md#who-can-create-collections). Its page opens after some seconds.

**To add assets,** you have to be an [editor](permissions.md#who-can-do-what-with-an-asset) of each. Either:

- choose **Add** in the card **Media** on the page of the collection, and tick them;
- tick them at `/media`, choose **Relate to**, and search for the collection; or
- choose the collection under **Related to** when you import files or edit an asset.

Assets in the catalog repo get a commit each, so adding many takes a while. To take an asset out, choose
**Edit** on its page and remove the collection under **Related to**.

**To change or delete a collection,** change its YAML. Backstage has no form for that:

- It is in the default entity bucket, such as `collections/summer-2026/collection.yaml`. The catalog sees a
  change within 5 minutes.
- You can change its title, description, owner and access. **Keep `metadata.name`**, as the assets name the
  collection by it, and it has to be the name of the folder.
- To delete the collection, delete its `collection.yaml`. **Its assets stay**, and only the collection's page is
  gone. They still name it under **Related to**, so a new collection with the same name would have them.

You can also write one yourself, in the folder `media` of the catalog repo:

```yaml
apiVersion: media.beverts312.io/v1alpha1
kind: MediaCollection
metadata:
  name: summer-2026
  title: Summer 2026
spec:
  owner: group:default/studio
  access: # optional, with the same rules as for assets
    readers: [group:default/family]
```

**A collection gives nobody access to its assets**; see
[Permissions](permissions.md#who-can-see-a-collection).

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

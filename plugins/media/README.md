# @beverts312/backstage-plugin-media

A page to browse the [media assets](../media-common/README.md) in the Backstage
catalog, and cards that play or show them on their own pages.

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-media
```

Apps with `app.packages: all` find it by themselves. Others add it to the `features`
of `createApp`.

It needs [media-backend](../media-backend/README.md), which serves the files. For files
in buckets, also add the bucket's host to the
[content security policy](../media-backend/README.md#content-security-policy), or they don't load.

[Media assets](../../docs/media/index.md) goes through all of it for one deployment, from a bucket
or folder to an asset that plays, with the permissions that a bucket needs.

## Browse

`/media` has a tab for each of these:

| Extension                      | Path                   | Shows                                                                                                                             |
| ------------------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `sub-page:media/assets`        | `/media/assets`        | The assets. `/media` leads here, and keeps the filters in the URL.                                                                |
| `sub-page:media/collections`   | `/media/collections`   | The [collections](#collections), and **New collection** for those who may create them.                                            |
| `sub-page:media/storage`       | `/media/storage`       | The [default buckets](../media-node/README.md#default-buckets), [others for media](#storage-locations), and mounted file systems. |
| `sub-page:media/scans`         | `/media/scans`         | [Scans](#scans) for files to import, for those who may import them.                                                               |
| `sub-page:media/imports`       | `/media/imports`       | [Imports](#imports) of many files, for those who may import them.                                                                 |
| `sub-page:media/workflow-runs` | `/media/workflow-runs` | The latest runs of [workflows](../media-backend/README.md#workflows), for the assets that you may edit.                           |

To turn one off, set it to `false` in `app.extensions`.

### Assets

The first tab shows the assets that you may see, as cards with their thumbnail, or an icon
without one. The search looks in the name, title, description, tags, camera, lens and codecs, in the
title, artist and album of audio, in the creator and keywords, and in SHA-256 checksums.
With [metadata](../media-backend/README.md#workflows), there are filters for the camera,
resolution, orientation and codec. All of it is in the URL, so that you can share a link to
what you see. The extension of the whole page is `page:media`.

Sorting by title goes by `metadata.title`, and by age by `spec.capturedAt`. Assets
without the field come last.

To run a [workflow](../media-backend/README.md#workflows) on several assets, tick them and choose
**Run workflow**. Each asset gets a run of its own. It shows for how many of them each workflow
is, and leaves out the others and those that it is running for already. The selection stays when
you go to another page or change the filters.

To [relate](#media-of-places-and-people) several assets to a place, person or anything else, tick
them and choose **Relate to**.

### Storage locations

First, it shows how much the files of the assets that you may see take up in each location, as a pie
chart and a table. Other files there don't count, and a file that several assets have counts once. S3 and
Google Cloud Storage buckets have an estimated cost per month, if there is a
[price](../../docs/storage-browser.md#size-and-cost) for their region and storage class.

Besides the default buckets, it lists the buckets in the catalog that are a
[media store](../media-node/README.md#buckets-in-the-catalog) or have this annotation, if you may
see them:

```yaml
metadata:
  annotations:
    media.beverts312.io/related: 'true'
```

It is only for this list: it gives nobody access, and doesn't make the bucket a store.

Those who may import files have **Scan** beside each bucket and file system, to
[find those that no asset has](#scans).

### Scans

A scan looks for videos, audio files and images that aren't in the library yet, which means that no asset
has them. Start one in either place:

- **Scan** at `/media/storage`, for a whole bucket or file system.
- **Scan for media** in the tab **Objects** of a bucket, for the open folder and all folders in it. This needs the
  [storage](../storage/README.md) plugin, and is the extension `storage-folder-action:media/scan`.

It goes on if you leave the page, and `/media/scans` has the scans of the last 30 days, of everyone who
may import files. Open one to filter what it found, tick files and choose **Import selected**, also while it
still runs. That works as [importing many files](#importing-files-from-buckets). The scan shows how far your imports
from the bucket are, and an imported file goes away from it. The backend says [what a scan leaves out](../media-backend/README.md#scanning-for-files).

### Imports

An import of many files goes on in the backend, so you can close its dialog, reload Backstage or leave it.
`/media/imports` has your own imports of the last 30 days, with how far each is, the new assets, and why
files failed. You can stop one there, which finishes the file that it is at.

### Workflow runs

Each run has its asset, how it went and who started it. With the
[temporal](../temporal/README.md) plugin, those who may see workflow runs there get a link to it.

## Cards on the asset's page

| Extension                     | Shows                                                                                                                                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity-card:media/player`    | A player for audio and video, with captions, or the image. Audio has its thumbnail as cover.                                                                                                                     |
| `entity-card:media/files`     | Every file, with its role, format, size, store and SHA-256, to download. Links to the bucket or file system if it is in the catalog, and to other assets with the same original.                                 |
| `entity-card:media/details`   | When it was made, how long it is, and who can view, edit and manage it. Editors can change that.                                                                                                                 |
| `entity-card:media/metadata`  | The camera, dimensions, exposure, color, tags, credits, location and so on, once the workflow for it has run. The location links to OpenStreetMap, and can be [set by hand](../media-common/README.md#location). |
| `entity-card:media/workflows` | The [workflows](../media-backend/README.md#workflows) that you can run on the asset, and how the last run of each went.                                                                                          |

The tab **Workflow history**, `entity-content:media/workflow-history`, has every run of a workflow on
the asset, with how it went and who started it. Only editors see the runs, and others see a note.

The player takes the first file that the browser says it can play: the proxy, then the
mezzanine, then the original. People can choose another, and it goes on at the same time.
Only metadata is loaded until someone presses play.

The URLs of files in buckets stop working after a while. The player then gets a new one,
and goes on where it was. If a file is missing or can't be played, it says which.

## Collections

A `MediaCollection` groups assets. The tab shows those that you may see, with how many of their assets you may
see. **New collection** is for those with the permission `media.collection.create`. It needs
[`media.defaults.entityBucket`](../media-backend/README.md#collections) in the backend.

An asset is in a collection if its `spec.relatedTo` names it, so the next section says how to add some. The page of
a collection has them in the card **Media**. To change or delete a collection, change
[its YAML](../../docs/media/index.md#collections).

## Media of places and people

An asset can be related to any entities in the catalog, with `spec.relatedTo`. There are three
ways to do that in Backstage, for those who may edit the asset:

- **Related to** in the form to edit or import it.
- **Relate to** at `/media`, for several assets at once.
- **Add** in the card **Media** on the page of a collection, place or person, to choose from all assets.

That card, `entity-card:media/related`, shows the assets that you may see, the newest first. It is
on every `MediaCollection`, `Place` and `User`, so also on people. To have it on other kinds, or fewer, set its
filter:

```yaml
# app-config.yaml
app:
  extensions:
    - entity-card:media/related:
        config:
          filter:
            kind: { $in: [mediacollection, place, user, component] }
```

To take an asset off a page, **Edit** the asset. Everyone who may view an asset sees the refs of
what it is related to, also of people that they may not see.

## Editing an asset

Those who may edit an asset have **Edit** in the details card. It changes the asset's YAML,
in [`media.catalogRepo`](../media-backend/README.md#editing-assets) with a commit, or in the
default entity bucket. If the YAML is somewhere else, it says where.

| Who                  | Can change                                                               |
| -------------------- | ------------------------------------------------------------------------ |
| Editors              | The title, description, tags, system, location and what it is related to |
| Admins and the owner | Also the owner, and who can view, edit and manage it                     |

The **location** is a latitude and longitude, such as `39.7392, -104.9903`, which is how Google Maps
copies them. It goes before the location from the file, and if you leave it empty, that one is used.
It [doesn't hide the location from the file](../media-common/README.md#location). To see locations on a map,
[turn that on](../maps/README.md#media-assets).

If someone else changed the same asset in the meantime, nothing is saved, and what you
typed stays in the form. The page shows a change as soon as the catalog has it, normally
in a few seconds.

## Importing files from buckets

With the [storage](../storage/README.md) plugin, videos, audio files and images in the tab
**Objects** of a bucket have a button **Import**. It asks for the title, owner and who can view
it, and makes an asset. To import many, select them and choose **Import selected**: they get
titles from their file names, and share the rest. Both can also run the workflows `proxy`,
`thumbnail` and `metadata` on the new assets, for those who may; none is ticked at first. They start
once the catalog has the asset. For a single file, the browser does that, also if the dialog is closed. Many files
are [imported in the background](#imports), and the backend starts their workflows. The extension is `storage-object-action:media/import`, for those with
the permission `media.asset.import`. The backend needs
[`media.defaults.entityBucket`](../media-backend/README.md#importing-files).

### From another plugin

A plugin that puts media files in a bucket can offer to import them. `useMediaImportDialog` gives
the dialog, or `undefined` if the app doesn't have this plugin or the user may not import files:

```tsx
import { useMediaImportDialog } from '@beverts312/backstage-plugin-media';

const ImportDialog = useMediaImportDialog();
// …
{
  ImportDialog && isOpen && (
    <ImportDialog
      entity={bucket} // the entity of the bucket
      objects={[
        {
          key: 'doorbell/1405.mp4',
          title: 'Front door',
          capturedAt: '2026-12-29T14:05:00Z',
          relatedTo: ['resource:default/front-door'],
        },
      ]}
      onDone={imported => {}}
      onClose={() => setIsOpen(false)}
    />
  );
}
```

All but `key` is optional. With `isRestricted`, the form starts with the user as the only viewer, and not
with everyone. Use it for private files. `workflowIds` are the workflows that are ticked at first. Those that
[run automatically](../media-backend/README.md#automatic-workflows) have nothing to tick, and the dialog never
starts them. `onDone` is called when the import starts, as it goes on in the
[background](#imports), and again with the files that are assets now if the dialog is still open at the end. The dialog shows what each file comes with, and what people choose to
relate the assets to is added to its `relatedTo`.

## Development

Run `yarn start` here and in [packages/dev-backend](../../packages/dev-backend/README.md),
and sign in as one of its users. Add `?switch-user` to any URL to choose another.
It has [example media](../../packages/dev-backend/README.md#example-media) of every type,
including restricted and broken ones. To import a file, sign in as Ada Admin and open
`/catalog/default/resource/prod-assets/objects?folder=images/`.

The e2e tests also run in CI. To run only them, from the root directory:

```bash
E2E_ONLY=media yarn test:e2e --project=@beverts312/backstage-plugin-media
```

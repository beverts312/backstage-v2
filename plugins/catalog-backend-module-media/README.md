# @beverts312/backstage-plugin-catalog-backend-module-media

Adds the `MediaAsset` kind, for audio, video and images, to the Backstage catalog. An
asset has one or more files, such as an original, a proxy and a thumbnail.

Assets are YAML in the catalog, or come from [scanning a store](#scanning-a-store) for
files. To browse and play them, add [media](../media/README.md) and
[media-backend](../media-backend/README.md).

## Installation

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-media
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-media'),
);
```

The catalog only accepts kinds that its rules allow. Allow `MediaAsset` only for the
location where your assets are:

```yaml
# app-config.yaml
catalog:
  locations:
    - type: url
      target: https://github.com/my-org/catalog/blob/main/media/**/*.yaml
      rules:
        - allow: [MediaAsset]
```

> [!WARNING]
> Don't add `MediaAsset` to `catalog.rules`. It would let anyone who can register a
> component add an asset, and an asset can name any file in your media stores.

## Adding assets

```yaml
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  name: beach-sunrise
  title: Beach at sunrise
  tags: [drone]
spec:
  type: video
  owner: group:default/studio
  system: summer-film
  capturedAt: '2026-07-04'
  files:
    - role: original
      store: archive
      path: 2026/beach-sunrise/original.mov
      mimeType: video/quicktime
    - role: proxy
      store: nas
      path: beach-sunrise/proxy.mp4
      mimeType: video/mp4
    - role: thumbnail
      store: nas
      path: beach-sunrise/thumb.jpg
      mimeType: image/jpeg
```

[media-common](../media-common/README.md#fields) lists every field. Whether a store
or file exists isn't checked.

`spec.access` can say who may view, edit and manage an asset. It needs a permission
policy; see [below](#permissions).

## Scanning a store

The module can scan folders of your [stores](../media-node/README.md#configuration), and
make assets of the media files that it finds:

```yaml
# app-config.yaml
media:
  stores:
    - name: nas
      type: file
      root: /media/nas
  ingest:
    - id: nas # names the scan. With another one, its assets are removed and added again
      store: nas
      path: projects # the whole store if you leave it out
      layout: folder # or flat
      defaults:
        owner: group:default/studio # required. `system` and `access` can be here too
      schedule: # this is the default
        frequency: { minutes: 30 }
        timeout: { minutes: 10 }
```

> [!IMPORTANT] > **Everyone who is signed in can see new assets**, unless `defaults.access` has
> `readers`. Set it if the store may have something that isn't for everyone.

To scan an S3 or Google Cloud Storage bucket that is in the catalog, put the same settings on
its entity instead; see
[Buckets in the catalog](../media-node/README.md#buckets-in-the-catalog). Such a scan starts,
changes and stops with the entity. **Without the scan or the bucket, its assets go too.** They
come back with it, and what `writeTo` wrote stays. After a mistake in any bucket's
`spec.media`, no assets are removed until it is fixed.

The layout says which files are one asset:

| Layout   | One asset is                                     | Example                                           | Its YAML           |
| -------- | ------------------------------------------------ | ------------------------------------------------- | ------------------ |
| `folder` | The files in a folder, at any depth              | `beach/DSC_01.mov`, `beach/proxy.mp4`             | `asset.yaml`       |
| `flat`   | The files in a folder whose names start the same | `beach.mov`, `beach.proxy.mp4`, `beach.thumb.jpg` | `beach.asset.yaml` |

What a file is for comes from its name, or that of its folder, such as `proxies/`:

| Role        | Words                                                              |
| ----------- | ------------------------------------------------------------------ |
| `original`  | `original`, `master`, or none                                      |
| `mezzanine` | `mezzanine`, `mezz`                                                |
| `proxy`     | `proxy`, `preview`                                                 |
| `thumbnail` | `thumbnail`, `thumb`, `poster`, `cover`, or the only picture there |
| `captions`  | `captions`, `subtitles`, `subs`, or any `.vtt` file                |

Anything after the word is a label, as in `beach.proxy.720p.mp4` or `proxy-720p.mp4`. A
folder named after a role belongs to the one that it is in. Hidden files, files in other
formats and, for `folder`, files outside any folder are ignored.

### Adding details

The YAML beside the files can say what they don't. All of it but the first two lines
is optional:

```yaml
apiVersion: media.beverts312.io/v1alpha1
kind: MediaAsset
metadata:
  title: Beach at sunrise
  tags: [drone]
spec:
  access:
    readers: [group:default/family]
```

- Without `spec.files`, the files are those that the scan finds. With it, only those that
  it lists. If you leave out `store` there, `path` starts at the folder of the YAML.
- It can only list files in its own folder or below. Otherwise, whoever can write there
  could see the files of any other asset.
- **Whoever can write to a scanned folder decides who sees its assets.** If they delete
  the YAML, the defaults apply again.

### What a scan does

- It reads only the YAML that changed, and never a media file.
- If the store can't be read, or nothing is found, all assets stay as they are.
- An asset with broken YAML keeps its last good version. After a restart, no asset is
  removed until every YAML file can be read.
- If two assets have the same name, the one that had it first keeps it. The other is left
  out until one of them has another `metadata.name`.
- In a folder, a file has to stay the same for a minute before it counts, as it may still
  be being copied. So a new file can take two scans to show up.

Each problem is logged once, as an error that says which file it is about.

### Writing YAML

By default, what a scan finds is only in the catalog. With `writeTo`, it also writes YAML
for each asset, where you can add details. Losing the database then loses nothing.

```yaml
media:
  ingest:
    - id: nas
      # …
      writeTo: { type: sidecar }
```

| `writeTo`                                                          | The YAML goes                                     |
| ------------------------------------------------------------------ | ------------------------------------------------- |
| `{ type: sidecar }`                                                | Beside the files, as `asset.yaml`                 |
| `{ type: store, store: cloud, path: media-yaml }`                  | To a folder of another store, or outside the scan |
| `{ type: git, url: https://github.com/acme/catalog, path: media }` | To a repo on GitHub, with one commit for a scan   |

A scan only changes the files of an asset in it: it adds new ones, takes out those that
are gone, and sets sizes. Your edits, comments and other fields stay. You can make them in
the file, or [on the asset's page](../media-backend/README.md#editing-assets).

- **It only changes YAML that it wrote**, which has the annotation
  `media.beverts312.io/scan`. Take that out of a sidecar to keep scans from changing it.
- `defaults` are only used for new YAML. Changing them doesn't change assets that have some.
- If someone changes the YAML during a scan, their change stays, and the scan adds its own
  the next time. In a folder there is a gap of a few milliseconds in which it can't tell,
  if the change isn't made by Backstage.
- YAML is never deleted. If all files of an asset are gone, it is left out of the catalog,
  or for a repo, the log says which file to delete.
- For `store` and `git`, YAML beside the files is only read for assets that have none in
  the new place yet, which then start with what it says.
- **The backend doesn't start if a folder to write to is read-only.** A bucket only shows
  that on the first write, which is logged. Its `allowedContentTypes` must have
  `application/yaml`.

For a repo:

- Add it to [`catalog.locations`](#installation), as `media/**/*.yaml`, with a rule that
  allows `MediaAsset`. The assets then come from there, and not from the scan.
- It needs `integrations.github` with `contents: write`, and a branch that takes commits
  without a pull request.
- **Whoever can read the repo sees the names of restricted assets.**
- You can move and rename the files in the folder, as they are found by the annotation.
  If you take that out, the scan can't find the file any more, and logs a problem.
- The first scan reads each file with a request, and GitHub allows 5,000 an hour. For
  more assets than that, use `sidecar` or `store`.

### Thumbnails and proxies

Many originals don't play in a browser. A scan can have a thumbnail and a small copy, a
proxy, made for assets that have none. It is off by default:

```yaml
media:
  ingest:
    - id: nas
      # …
      derive:
        thumbnail: true # a JPEG for video and images, at most 640 pixels
        proxy: true # an MP4 (H.264 and AAC) of at most 1280 pixels, or an M4A for audio
```

It needs [Temporal](../temporal-node/README.md) and the
[media worker](../../temporal/README.md#media), which has ffmpeg and access to the store.

- The new files go beside the original, such as `beach/proxy.mp4` and `beach/thumb.jpg`,
  or `beach.proxy.mp4` for `flat`. **The next scan adds them**, with the duration, size in
  pixels and codec of the original, unless the YAML has other values for those.
- **Originals are only read, and no file is ever replaced.** If you delete a file that was
  made, scans don't make it again. An editor can, on the asset's page.
- A file that can't be used is logged once, with the reason. It is tried again when it
  changes, if an editor asks for it, or once Temporal has forgotten about it, by default
  after 30 days.
- If Temporal is down, scans go on without this, and ask again the next time.
- Nothing is made for an asset if its own YAML lists its files, or from a file in another
  store, outside the folder of the scan or in SVG.
- For a repo, only the files in the store count, and not what the YAML in the repo says.
- Without `writeTo`, the duration and size are lost once Temporal has forgotten about it
  and Backstage restarts.

## Relations

| From     | Relation              | To         |
| -------- | --------------------- | ---------- |
| an asset | `ownedBy` / `ownerOf` | its owner  |
| an asset | `partOf` / `hasPart`  | its system |

If an asset has `access.readers`, the relations are only on the asset. On its owner or
system, they would show its name to everyone.

## Permissions

**Without a permission policy that uses them, `spec.access` does nothing**, and
everyone who is signed in can see every asset.

The module adds a rule to the catalog, `HAS_MEDIA_ROLE`, and exports conditions for
it. This hides restricted assets, and leaves other entities alone:

```ts
import {
  catalogConditions,
  createCatalogConditionalDecision,
} from '@backstage/plugin-catalog-backend/alpha';
import { mediaConditions } from '@beverts312/backstage-plugin-catalog-backend-module-media';

// In your policy, for the catalog.entity.read permission:
return createCatalogConditionalDecision(permission, {
  anyOf: [
    { not: catalogConditions.isEntityKind({ kinds: ['MediaAsset'] }) },
    mediaConditions.hasMediaRole({
      role: 'reader',
      claims: user.info.ownershipEntityRefs,
    }),
  ],
});
```

`role` is `reader`, `editor` or `admin`, and each also allows those
with a role after it. The owner
is an admin. Use `editor` for `media.asset.update`, and `admin` for
`media.asset.access.update` and `catalog.entity.delete`.

Also deny `catalog.location.create`, `catalog.location.analyze` and
`catalog.entity.validate` to those who may not see every asset, if the backend can read
the files of your assets. With those, it would read one for them.

## Errors

An asset with a mistake is reported as a processing error that names each field. It
isn't added to the catalog, or if it is already there, stays as it was.

The catalog stores entity refs in full and in lower case, such as
`group:default/studio` for `Studio`, so that assets can be found by them.

## Development

Run `yarn start` in this package to start a catalog backend with only this module
added.

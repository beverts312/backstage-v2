# @beverts312/backstage-plugin-catalog-backend-module-media

Adds the `MediaAsset` kind, for audio, video and images, to the Backstage catalog. An
asset has one or more files, such as an original, a proxy and a thumbnail. It also adds the
`MediaCollection` kind, to [group assets](../media-common/README.md#collections).

Assets are YAML in the catalog, and their files are in
[stores](../media-node/README.md#configuration). To browse and play them, add [media](../media/README.md) and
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
        - allow: [MediaAsset, MediaCollection]
```

> [!WARNING]
> Don't add these to `catalog.rules`. It would let anyone who can register a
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
  relatedTo: [place:default/beach-house, user:default/jane]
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

### In a bucket

With [`media.defaults.entityBucket`](../media-node/README.md#default-buckets), the module also
provides the assets that were
[imported](../media-backend/README.md#importing-files). It reads `assets/<name>/asset.yaml` in
that bucket, for each `<name>`, the [collections](../media-backend/README.md#collections) in
`collections/<name>/collection.yaml`, and nothing else there.

- It looks for changes every 5 minutes, and at once after an import or edit in Backstage.
- Each file has one `MediaAsset` or `MediaCollection`, in the namespace `default` and with the name of its folder.
- A file with a mistake keeps its last good version, and the log says what is wrong.
- If the bucket can't be read, every asset stays as it is. If a file is deleted, its asset is
  removed.
- `catalog.rules` don't apply here. **Whoever can write to the bucket can add assets.**

## Relations

| From         | Relation                 | To                         |
| ------------ | ------------------------ | -------------------------- |
| an asset     | `ownedBy` / `ownerOf`    | its owner                  |
| a collection | `ownedBy` / `ownerOf`    | its owner                  |
| an asset     | `partOf` / `hasPart`     | its system                 |
| an asset     | `relatedTo` / `hasMedia` | each entity in `relatedTo` |

If an asset or collection has `access.readers`, the relations are only on itself. On its owner, system
and so on, they would show its name to everyone.

## Permissions

**Without a permission policy that uses them, `spec.access` does nothing**, and
everyone who is signed in can see every asset.

The module adds a rule to the catalog, `HAS_MEDIA_ROLE`, and exports conditions for
it. This hides restricted assets and collections, and leaves other entities alone:

```ts
import {
  catalogConditions,
  createCatalogConditionalDecision,
} from '@backstage/plugin-catalog-backend/alpha';
import { mediaConditions } from '@beverts312/backstage-plugin-catalog-backend-module-media';

// In your policy, for the catalog.entity.read permission:
return createCatalogConditionalDecision(permission, {
  anyOf: [
    {
      not: catalogConditions.isEntityKind({
        kinds: ['MediaAsset', 'MediaCollection'],
      }),
    },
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
`media.asset.access.update` and `catalog.entity.delete`. `media.asset.import` isn't about an
asset: only allow it to those who may read every bucket. `media.collection.create` isn't about a
collection either.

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

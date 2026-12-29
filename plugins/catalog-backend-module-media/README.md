# @beverts312/backstage-plugin-catalog-backend-module-media

Adds the `MediaAsset` kind, for audio, video and images, to the Backstage catalog. An
asset has one or more files, such as an original, a proxy and a thumbnail.

This is the first part of the media plugins. There is nothing to play or browse assets
with yet; see [the epic](https://github.com/beverts312/backstage-v2/issues/423).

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

`spec.access` can say who may view an asset, but
[nothing enforces it yet](../media-common/README.md#access).

## Relations

| From     | Relation              | To         |
| -------- | --------------------- | ---------- |
| an asset | `ownedBy` / `ownerOf` | its owner  |
| an asset | `partOf` / `hasPart`  | its system |

If an asset has `access.readers`, the relations are only on the asset. On its owner or
system, they would show its name to everyone.

## Errors

An asset with a mistake is reported as a processing error that names each field. It
isn't added to the catalog, or if it is already there, stays as it was.

The catalog stores entity refs in full and in lower case, such as
`group:default/studio` for `Studio`, so that assets can be found by them.

## Development

Run `yarn start` in this package to start a catalog backend with only this module
added.

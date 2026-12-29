# @beverts312/backstage-plugin-media-common

The `MediaAsset` catalog kind, for audio, video and images, and helpers to read it.

## Exports

- **Constants** (`constants.ts`): `MEDIA_PLUGIN_ID`, `MEDIA_ASSET_API_VERSION`,
  `MEDIA_ASSET_KIND`, `MEDIA_ASSET_TYPES` and `MEDIA_FILE_ROLES`.
- **Types** (`types.ts`): `MediaAssetEntity`, and the parsed `MediaAssetSpec`,
  `MediaFile` and `MediaAccess`.
- **Helpers** (`entity.ts`): `isMediaAsset`; `getMediaAssetSpec`, which validates and
  reads an asset; `isRestricted`; and `pickPlayableFile`, which picks the best file
  that the browser can play.

## Fields

A media asset has `apiVersion: media.beverts312.io/v1alpha1`, `kind: MediaAsset` and
this spec. Any other field is an error. Entity refs without a namespace use the
asset's own.

| Field        |                                                                                  |
| ------------ | -------------------------------------------------------------------------------- |
| `type`       | Required. `audio`, `video` or `image`.                                           |
| `owner`      | Required. A `Group` by default.                                                  |
| `system`     | The `System` that it is part of.                                                 |
| `capturedAt` | A date, `2026-07-04`, or a date and time with an offset, `2026-07-04T06:12:00Z`. |
| `duration`   | In seconds.                                                                      |
| `files`      | Required, with at least one file. See below.                                     |
| `access`     | Who may do what with it. See below.                                              |

The title, description and tags are in `metadata`, as for any entity.

### Files

| Field             |                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `role`            | Required. `original`, `mezzanine`, `proxy`, `thumbnail`, `captions` or `other`.                |
| `label`           | Tells files with the same role apart, such as `720p`. Required for `other`.                    |
| `store`           | Required. The name of a store, with only `a-z`, `0-9` and `-`. Never a URL or bucket.          |
| `path`            | Required. Where the file is in the store, without a leading `/`, and with no `.` or `..` part. |
| `mimeType`        | Required. Without parameters, such as `video/mp4`. A thumbnail has to be an image.             |
| `size`            | In bytes.                                                                                      |
| `width`, `height` | In pixels.                                                                                     |
| `codec`           | Free text, such as `h264`.                                                                     |

A role can be there more than once, but not the same file.

### Access

> [!WARNING]
> Nothing enforces this yet. Until
> [#427](https://github.com/beverts312/backstage-v2/issues/427) is done, everyone who
> can sign in can see every asset, so don't add one that they shouldn't know about.

`readers`, `editors` and `admins` are lists of users and groups, such as
`group:default/family`. Each has to say `user:` or `group:`.

- Without `readers`, everyone who is signed in may view the asset.
- `editors` may also edit its details, and `admins` and the owner may also change its
  access.
- **An empty list is an error**, so that it can't be taken for "everyone". Leave out
  a list that isn't needed.

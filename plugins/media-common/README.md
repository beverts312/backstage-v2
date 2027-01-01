# @beverts312/backstage-plugin-media-common

The `MediaAsset` catalog kind, for audio, video and images, the `MediaCollection` kind, to group them, and
helpers to read both.

## Exports

- **Constants** (`constants.ts`): `MEDIA_PLUGIN_ID`, `MEDIA_ASSET_API_VERSION`,
  `MEDIA_ASSET_KIND`, `MEDIA_COLLECTION_KIND`, `MEDIA_ASSET_TYPES`, `MEDIA_FILE_ROLES`,
  `MEDIA_ACCESS_ROLES`, the relations `RELATION_RELATED_TO` and `RELATION_HAS_MEDIA`, and
  `MEDIA_RELATED_ANNOTATION`, which lists a bucket with those for media.
- **Types** (`types.ts`): `MediaAssetEntity`, and the parsed `MediaAssetSpec`,
  `MediaFile` and `MediaAccess`; `MediaCollectionEntity` and the parsed `MediaCollectionSpec`.
- **Permissions** (`permissions.ts`): `media.asset.update` and
  `media.asset.access.update` for one asset, which are in `mediaPermissions`, and
  `media.asset.import`, to make assets of files in buckets; and `media.collection.create`.
- **Formats** (`formats.ts`): `getMediaFormat`, which tells the type and MIME type of a file
  by its extension.
- **Scans** (`scan.ts`): the types of scans for media files that no asset has.
- **Helpers** (`entity.ts`): `isMediaAsset`; `getMediaAssetSpec`, which validates and
  reads an asset; `getMediaAssetLocation`; `isRestricted`; and `pickPlayableFile`, which picks the best file
  that the browser can play. For collections, `isMediaCollection` and `getMediaCollectionSpec`.

## Fields

A media asset has `apiVersion: media.beverts312.io/v1alpha1`, `kind: MediaAsset` and
this spec. Any other field is an error. Entity refs without a namespace use the
asset's own.

| Field        |                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------- |
| `type`       | Required. `audio`, `video` or `image`.                                                       |
| `owner`      | Required. A `Group` by default.                                                              |
| `system`     | The `System` that it is part of.                                                             |
| `relatedTo`  | What it shows or is about. A list of entity refs of any kind, such as `place:default/house`. |
| `capturedAt` | A date, `2026-07-04`, or a date and time with an offset, `2026-07-04T06:12:00Z`.             |
| `location`   | `latitude` and `longitude` in degrees, if someone set them by hand. See below.               |
| `duration`   | In seconds.                                                                                  |
| `files`      | Required, with at least one file. See below.                                                 |
| `metadata`   | What the original says about itself. See below.                                              |
| `access`     | Who may do what with it. See below.                                                          |

The title, description and tags are in `metadata`, as for any entity.

Everyone who may view an asset sees the refs in `relatedTo`, also of entities that they may not
see, such as people.

### Location

`metadata.location` is what the file says. To add or correct it, write the right one in `location`, which
goes first and stays when the workflow runs again. `getMediaAssetLocation` gives the one that applies.

```yaml
spec:
  location: { latitude: 39.7392, longitude: -104.9903 }
```

**This doesn't hide the location from the file.** Everyone who may view the asset can still see that in
`metadata` and in the file.

`metadata.location` is only there once the workflow for it has run, so older assets may need that first. The
[maps plugin](../maps/README.md#media-assets) can show either on a map.

### Files

| Field             |                                                                                                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `role`            | Required. `original`, `mezzanine`, `proxy`, `thumbnail`, `captions` or `other`.                                                                                                                            |
| `label`           | Tells files with the same role apart, such as `720p`. Required for `other`.                                                                                                                                |
| `store`           | Required. The name of a [store](../media-node/README.md#configuration), with only `a-z`, `0-9` and `-`, or the entity ref of a bucket in the catalog, such as `resource:default/raw-footage`. Never a URL. |
| `path`            | Required. Where the file is in the store, without a leading `/`, and with no `.` or `..` part.                                                                                                             |
| `mimeType`        | Required. Without parameters, such as `video/mp4`. A thumbnail has to be an image.                                                                                                                         |
| `size`            | In bytes.                                                                                                                                                                                                  |
| `width`, `height` | In pixels.                                                                                                                                                                                                 |
| `codec`           | Free text, such as `h264`.                                                                                                                                                                                 |
| `sha256`          | Its SHA-256, as 64 hexadecimal digits in lower case.                                                                                                                                                       |

A role can be there more than once, but not the same file.

### Metadata

The workflow [Extract metadata](../media-backend/README.md#workflows) writes these. All are
optional, but there has to be at least one, and also in each of the groups at the end. It also
sets the size, dimensions, codec and `sha256` of the original in `files`.

| Field           |                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `camera`        | Make and model, such as `Google Pixel`.                                                                                                           |
| `lens`          | Its model.                                                                                                                                        |
| `frameRate`     | In frames per second.                                                                                                                             |
| `bitrate`       | Of the whole file, in bits per second.                                                                                                            |
| `audioCodec`    | Of a video, such as `aac`.                                                                                                                        |
| `audioChannels` | How many.                                                                                                                                         |
| `sampleRate`    | In hertz.                                                                                                                                         |
| `orientation`   | `landscape`, `portrait` or `square`.                                                                                                              |
| `resolution`    | A name for the size, such as `4k` or `12 MP`.                                                                                                     |
| `location`      | `latitude` and `longitude` in degrees, and `altitude` in metres, if known.                                                                        |
| `timecode`      | Of the first frame of a video, such as `01:00:00:00`.                                                                                             |
| `exposure`      | Of an image: `shutterSpeed` in seconds, `aperture`, `iso`, `focalLength` and `focalLength35mm` in millimetres, and `flash`, for whether it fired. |
| `color`         | Of a video: `profile` (of the codec), `pixelFormat`, `bitDepth`, `space`, and `hdr`: `HDR10`, `HLG` or `Dolby Vision`.                            |
| `tags`          | Of audio: `title`, `artist`, `album`, `track`, `genre` and `year`.                                                                                |
| `credits`       | `creator`, `copyright`, `description`, `keywords` (a list) and `software`.                                                                        |

### Access

`readers`, `editors` and `admins` are lists of users and groups, such as
`group:default/family`. Each has to say `user:` or `group:`.

- Without `readers`, everyone who is signed in may view the asset.
- `editors` may also edit its details, and `admins` and the owner may also change its
  access.
- **An empty list is an error**, so that it can't be taken for "everyone". Leave out
  a list that isn't needed.

A permission policy has to enforce this. Without one, everyone who is signed in can
see every asset. See
[the catalog module](../catalog-backend-module-media/README.md#permissions).

## Collections

A collection has the same `apiVersion`, `kind: MediaCollection` and this spec. Any other field is an error.

| Field    |                                                                              |
| -------- | ---------------------------------------------------------------------------- |
| `owner`  | Required. A `Group` by default.                                              |
| `access` | Who may view it, [as for assets](#access). Nobody gets access to its assets. |

It doesn't list its assets: **an asset is in a collection if its `relatedTo` names it**, such as
`mediacollection:default/summer-2026`. So everyone who may view an asset sees the refs of its collections, also of
those that they may not view.

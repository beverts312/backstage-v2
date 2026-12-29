# @beverts312/backstage-plugin-media

Plays audio and video and shows images on the pages of
[media assets](../media-common/README.md) in the Backstage catalog.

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

## Cards

| Extension                   | Shows                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `entity-card:media/player`  | A player for audio and video, with captions, or the image. Audio has its thumbnail as cover. |
| `entity-card:media/files`   | Every file, with its role, format, size and store, to download.                              |
| `entity-card:media/details` | When it was made, how long it is, and who can view, edit and manage it.                      |

The player takes the first file that the browser says it can play: the proxy, then the
mezzanine, then the original. People can choose another, and it goes on at the same time.
Only metadata is loaded until someone presses play.

The URLs of files in buckets stop working after a while. The player then gets a new one,
and goes on where it was. If a file is missing or can't be played, it says which.

## Development

Run `yarn start` here and in [packages/dev-backend](../../packages/dev-backend/README.md),
and sign in as one of its users. Add `?switch-user` to any URL to choose another.
The dev backend has no media assets yet. Add a store and a location of your own to its
`app-config.yaml`; [media-node](../media-node/README.md#configuration) has the fields.

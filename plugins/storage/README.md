# storage

Adds a tab **Objects** to the catalog pages of S3 and Cloud Storage buckets, to browse
their folders and download, upload and delete files. A card **Storage** on their overview
has the size, and about what that costs a month.

It is for buckets of the [cloud-resources](../cloud-resources/README.md) plugin: a
`Resource` with `spec.type: bucket`, the vendor `aws` or `google`, and an `externalId`.

File systems with `spec.mounts` have the tab too, if they are in
[`storage.mounts`](../storage-node/README.md#configuration), such as the share of a NAS. Those can
only be browsed and downloaded from.

## Installation

```sh
yarn workspace app add @beverts312/backstage-plugin-storage
```

An app with `app.packages: all` finds it by itself. It needs
[storage-backend](../storage-backend/README.md), and a permission policy:
**with a policy that allows everything, everyone who is signed in can change every
bucket.** In this repo only those in `global.storage.admin` may. See
[docs/storage-browser.md](../../docs/storage-browser.md).

The app asks for the permission `storage.object.read` when it starts, and leaves the tab
out for others. The card needs `storage.usage.read`. Uploading and deleting need `storage.object.write` and
`storage.object.delete`.

## What it does

- A file with the same name is only replaced after a question.
- Files are always downloaded, and never shown in Backstage.
- Other plugins can add a button to files, with [storage-react](../storage-react/README.md).
  The [media](../media/README.md) plugin adds **Import**. Files can be selected if there is
  an action for many at once.
- One file at a time can be uploaded or deleted. Folders appear when a file is put in
  them: use `/` in its name.
- Objects with names such as `/a` or `a//b` are listed, but can't be used.

## Development

Run `yarn start` here and in `packages/dev-backend`, sign in as Ada Admin and open
`/catalog/default/resource/prod-assets/objects`, or `analytics-exports` for Cloud
Storage. Those buckets are in memory.

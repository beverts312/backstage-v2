# Troubleshooting

The log of Backstage has the reason for most problems. In production, that is the log of its
container.

## Storage locations

- **Backstage doesn't start:** the log says which setting is wrong.
- **A bucket in the catalog is no store:** the log has its name, and why. It takes some minutes after a
  change on `main`. Check its [`spec.media`](storage-locations.md#fields-and-annotations), and that its
  entity is under `aws/` or `google/` in the catalog repo.
- **A bucket isn't in the tab Storage locations:** it needs `spec.media` or
  [the annotation](storage-locations.md#fields-and-annotations), with `'true'` in quotes. Stores in the
  app config are never there.
- **A NAS isn't there:** `by` and `path` of its `spec.mounts` have to match `storage.mounts`.
- **The log says that a store can't be reached:** for a NAS or folder, check that the disk is mounted and
  has a file in it, and recreate the container if the disk came later. For a bucket, check the region, the
  endpoint and the [credentials](storage-locations.md#authentication).

## Importing

- **There is no tab Objects, or no Import:** you aren't in
  [`global.storage.admin`](permissions.md#who-can-import), or the file has no ending that Backstage knows.
  Reload the page after a change, as the app asks once.
- **"This can't be imported":** the message says what is missing, such as the
  [default entity bucket](storage-locations.md#default-buckets). A bucket has to come from
  `media.buckets.locations`, which is `aws/` and `google/` in the catalog repo.
- **There are no workflows to tick:** they [run automatically](workflows.md#run-them-automatically), or you have to
  [set them up](workflows.md#set-them-up) first.
- **There are two assets of one file:** it was imported twice. Backstage doesn't check for that. Delete
  the `asset.yaml` of one.

## Collections

- **There is no New collection:** you can't [create them](permissions.md#who-can-create-collections).
- **An asset can't be added:** you have to be an [editor](permissions.md#who-can-do-what-with-an-asset) of it.
- **Others see fewer assets in a collection:** each asset has
  [its own access](permissions.md#who-can-see-a-collection).
- **A change to `collection.yaml` doesn't show:** it can take 5 minutes. If the file has a mistake, the last good
  version stays, and the log says what is wrong.

## Viewing assets

- **An asset doesn't show up:** it takes some minutes after a change on `main`. Otherwise, its YAML may
  have a mistake, which the log names, or you [may not view it](permissions.md#who-can-do-what-with-an-asset).
- **A file in a bucket doesn't play or show, and the browser's console says that a policy blocks it:** its
  host isn't in [`backend.csp`](storage-locations.md#let-browsers-load-the-files).
- **"Your browser can't play this file":** [generate a proxy](workflows.md), or make a copy that it can play
  and add it to the asset with the role `proxy`.
- **It used to play:** the file may have been moved or deleted, or its storage location taken out.
- **There is no Edit, or it can't save:** you have to be an
  [editor](permissions.md#who-can-do-what-with-an-asset). For assets in the catalog repo, `GITHUB_TOKEN`
  has to be able to write to it.

## Workflows

- **There is no card Workflows:** you may not edit the asset, no workflow is for it, or
  `temporal.connections` isn't set.
- **No workflow ran on an imported file:** it can take a minute or two after the asset is in the catalog.
  Otherwise, [the storage location](storage-locations.md#settings-for-workflows) may turn it off, also by a mistake, or
  Temporal can't be reached. The log says which.
- **The settings of a bucket or NAS don't count:** its entity has to be from `media.buckets.locations`. The log
  names those that aren't.
- **A run fails because of where thumbnails or proxies go:** the run names the bucket. It has to be in the
  catalog, from `media.buckets.locations`, and not a file system.
- **A workflow keeps waiting for a worker:** the media worker isn't running, or uses another Temporal or
  task queue. See `docker compose logs media-worker` in `temporal/`.
- **It can't change the asset:** its YAML has to be in the default entity bucket or the catalog repo, and
  the asset in the namespace `default`.
- **It fails for a long video:** the result may be over
  [`storage.maxUploadBytes`](workflows.md#set-them-up).
- **A run isn't in the history:** Temporal forgot it before Backstage saved how it ended.

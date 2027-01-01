# @beverts312/backstage-plugin-media-backend

A backend plugin that serves the files of [media assets](../media-common/README.md) to
browsers, changes the YAML of assets, makes assets of files in buckets, creates collections, scans buckets
for files without an asset, and runs Temporal workflows on assets. Someone can load a file if they may see the
asset in the catalog.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-media-backend'));
```

It also needs [catalog-backend-module-media](../catalog-backend-module-media/README.md),
and a permission policy to
[keep restricted assets from people](../catalog-backend-module-media/README.md#permissions).
Without a policy, everyone who is signed in can load every file.

## Configuration

The stores are in `media.stores`, or are buckets in the catalog; see
[media-node](../media-node/README.md#configuration).

```yaml
media:
  signedUrls:
    ttl: { minutes: 60 } # optional: how long a link to a file in a bucket works
```

### Editing assets

Editors can change an asset on its page if its YAML is in `media.catalogRepo`:

```yaml
media:
  catalogRepo:
    url: https://github.com/acme/catalog
    branch: main # the default
    path: media # the default: the folder with the assets, at any depth
```

Assets in the [default entity bucket](#importing-files) can be changed too. For others, the
page says where the YAML is.

- **Changes are commits to `branch`**, without a pull request. They need
  `integrations.github` with `contents: write`, and a branch that takes commits from it.
  The message names the asset and who changed it, but not what they changed.
- Only the fields that are different are written. Comments and other fields stay.
- If someone changes its files at the same time, that is no conflict. A change by someone else
  to what is edited here is, and gives 409.
- The owner or one of the admins has to be a user, or a group with members, in the catalog,
  so that a typo can't leave an asset that nobody can manage. This doesn't check that they
  can sign in. `media.admins` can always change it.
- Each try is in the [audit log](https://backstage.io/docs/backend-system/core-services/auditor)
  as `asset-update`, with who, which asset and which fields, but not what is in them.

### Importing files

```yaml
media:
  buckets:
    locations: [https://github.com/acme/catalog/tree/main/google/]
  defaults:
    entityBucket: acme-media # the entity of a bucket in the catalog
```

Files in any bucket from `locations`, and in any
[mounted file system](../media-node/README.md#file-systems-in-the-catalog), can then be imported as assets. The YAML of an asset goes
to `assets/<name>/asset.yaml` in `entityBucket`, and
[catalog-backend-module-media](../catalog-backend-module-media/README.md) reads it from there.
[media-node](../media-node/README.md#default-buckets) has the other settings in `defaults`.

- It takes two permissions, `media.asset.import` and `storage.object.read`. **Give the first
  one only to those who may read every bucket**, as whoever can see the asset can see its file.
- Each try is in the audit log as `asset-import`, with who, which file and which asset.

### Collections

`POST /api/media/collections` creates a `MediaCollection`, with a title, an optional description, and `sharing` for its
owner and access. Its YAML goes to `collections/<name>/collection.yaml` in `entityBucket`. If the name is taken, it
gets a random ending, and nothing is replaced.

- It takes the permission `media.collection.create`.
- Each try is in the audit log as `collection-create`, with who and which collection.

### Workflows

Editors can run Temporal workflows on an asset. This needs a cluster in
[`temporal.connections`](../temporal-node/README.md#configuration), and a worker. Three are
there without any config: `proxy`, `thumbnail` and `metadata`, for the worker in
[temporal/media-worker](../../temporal/README.md#media-worker). Change them or add others by ID:

```yaml
media:
  workflows:
    proxy:
      enabled: false
    transcribe:
      title: Transcribe
      workflowType: transcribeWorkflow
      taskQueue: my-queue
      allow: [group:default/studio]
      filter:
        spec.type: { $in: [video, audio] }
```

| Setting        |                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `title`        | Required, except for the built-in ones, as are the next two.                                                                 |
| `workflowType` | The name of the workflow in the worker.                                                                                      |
| `taskQueue`    | `media` for the built-in ones.                                                                                               |
| `namespace`    | Of Temporal. Defaults to `default`.                                                                                          |
| `description`  | Shows below the title.                                                                                                       |
| `allow`        | Users and groups who may run it. Without it, all editors of the asset. It gives nothing to those who may not edit the asset. |
| `filter`       | Which assets it is for. Without it, all.                                                                                     |
| `automatic`    | `true` runs it on each imported asset by itself. Defaults to `false`.                                                        |
| `enabled`      | `false` turns it off.                                                                                                        |

`filter` is a [filter predicate](https://www.npmjs.com/package/@backstage/filter-predicates)
on the entity of the asset, so on any of its fields:

```yaml
filter:
  $all:
    - spec.files: { $contains: { role: original, mimeType: image/heic } }
    - metadata.tags: { $contains: drone }
    - $not: { spec.metadata.camera: { $hasPrefix: Google } }
```

It has `$all`, `$any`, `$not`, `$in`, `$exists`, `$contains` and `$hasPrefix`, but can't tell
whether a number is bigger. The built-in ones also never run on assets that they can't work with.

- Both are checked for each start, which is in the audit log as `asset-workflow-start`.
- An asset has at most one run of a workflow at a time, for at most 48 hours.
- Temporal's own list of runs doesn't say which asset one is for, but its input does.

#### Automatic workflows

With `automatic: true`, a workflow runs on each asset that is [imported](#importing-a-file), and on no
others. What to run is saved with the import, and a task starts it within about a minute after the
catalog has the asset, if `filter` matches. So it doesn't matter if the browser is closed or Backstage
restarts.

- The bucket or file system of the file can
  [turn it on or off](../media-node/README.md#settings-of-a-bucket-or-file-system) for its own files.
- `allow` isn't checked, as the config decided to run it. The run is in the name of who imported the file,
  and in the audit log as `asset-workflow-start` with `automatic: true`.
- If the catalog or Temporal can't be reached, it tries again for 24 hours. Then the log has a warning.
- `metadata` shows everyone who can view an asset where it was taken, if the file says so.

#### Your own workers

A workflow gets one argument, `{ asset, workflow, run }`: the entity ref of the asset, the ID
from the config, and a secret for this run. With `run`, and a
[static token](https://backstage.io/docs/auth/service-to-service-auth/#static-tokens) for the
plugin `media`, its worker can use these, for as long as the workflow is running:

| Request                     |                                                                                                                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/media/runs/<run>` | The type and files of the asset. `source` is the place of the best one to make others from. `sourceFolder` is the folder in Backstage that has it, if it is not in a bucket.                                                               |
| `GET …/files/<index>`       | A file, also in ranges.                                                                                                                                                                                                                    |
| `PUT …/outputs/<role>`      | Adds a file to the asset, with its type in `Content-Type`, and `label`, `width`, `height` and `codec` in the query. It replaces what was made with that role and label before. Any [role](../media-common/README.md#files) but `original`. |
| `PUT …/metadata`            | JSON with `file`, `duration`, `capturedAt` and `metadata`; see `MediaRunMetadata` in media-common.                                                                                                                                         |

Files can be JPEG, PNG, WebP, MP4, WebM, M4A, MP3, VTT, plain text and JSON, up to
`storage.maxUploadBytes`. They go to `assets/<name>/` in `media.defaults.thumbnailBucket` or
`proxyBucket`, unless the storage location of the `original`
[names other places](../media-node/README.md#settings-of-a-bucket-or-file-system). If a result is in
another place than the last one, the asset only has the new one, and the old file stays. Each change is in the audit log as `asset-workflow-result`.

If a failure has the type `MediaProblem`, people see its message. For others, they are told
to look in Temporal.

### Content security policy

Browsers only play and show files from hosts that the app allows. If files are in a
bucket, add its host, such as `<bucket>.s3.<region>.amazonaws.com`,
`<bucket>.s3.<region>.wasabisys.com` or `storage.googleapis.com`:

```yaml
backend:
  csp:
    media-src: ["'self'", 'https://acme-media.s3.eu-central-1.wasabisys.com']
    img-src:
      ["'self'", 'data:', 'https://acme-media.s3.eu-central-1.wasabisys.com']
```

For [buckets in the catalog](../media-node/README.md#buckets-in-the-catalog),
`https://storage.googleapis.com` is for all on Google Cloud, and
`https://*.s3.us-east-1.amazonaws.com` for all in one AWS region.

## API

`GET` or `HEAD /api/media/assets/<namespace>/<name>/files/<index>`

`index` is the place of the file in `spec.files`, from 0. `?download` saves the file
under its own name, instead of showing it.

| File                                                       | Answer to `GET`                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| In a bucket                                                | A redirect to a signed URL. The bytes don't go through Backstage.     |
| In a folder                                                | Streamed, with `Range`, `If-Range`, `ETag` and `If-None-Match`.       |
| A thumbnail, captions or an SVG, also if it is in a bucket | Streamed, as they are small, need CORS, or could have a script in it. |

`HEAD` always gets the size and time of the file, so it tells whether a file is there.

| Status |                                                                                         |
| ------ | --------------------------------------------------------------------------------------- |
| 401    | Not signed in.                                                                          |
| 403    | Called by a plugin. A plugin uses [media-node](../media-node/README.md) instead.        |
| 404    | No such asset, **or the user may not see it**; the two look the same. Or no such file.  |
| 503    | The store can't be reached, or refuses. The log says which file and what kind of error. |

### Changing an asset

`GET /api/media/details/<namespace>/<name>` gives what the asset's YAML says, for those
with `media.asset.update` for it. If Backstage can't write there, `isEditable` is false,
and `source` says where it is.

`PUT` changes it. `version` is the one from `GET`. `details`, `relatedTo`, `location` and `sharing` can each
be left out, and then stay as they are, but have to be complete otherwise. `location` is the one that was
[set by hand](../media-common/README.md#location), and `null` takes it out. `sharing` also takes `media.asset.access.update`.

```json
{
  "version": "…",
  "change": {
    "details": { "title": "Beach at dawn", "tags": ["drone"] },
    "relatedTo": ["place:default/beach-house"],
    "location": { "latitude": 39.7392, "longitude": -104.9903 },
    "sharing": {
      "owner": "group:default/studio",
      "access": { "editors": ["user:default/jane"] }
    }
  }
}
```

### Importing a file

`bucket` can also be the entity ref of a mounted file system.

`GET /api/media/imports?bucket=<entity ref>` says whether the bucket is public and where the
YAML would go, or why nothing can be imported. `workflows` has the built-in ones that the user can
run on new assets, and with `isAutomatic` those that
[run by themselves](#automatic-workflows), which nobody has to start. `POST /api/media/imports` makes an asset, and
answers with its `entityRef` and the `source` of its YAML:

```json
{
  "bucket": "resource:default/raw-footage",
  "path": "2026/beach.mov",
  "details": { "title": "Beach at dawn", "tags": ["drone"] },
  "sharing": { "owner": "group:default/studio" }
}
```

It can have `relatedTo` and `capturedAt` too. The name comes from the title, or without one, from the file. It never replaces an asset: if
the name is taken, it gets a random suffix, such as `beach-at-dawn-3f9a1c07`. An asset of a file in a public bucket can't have
`access.readers`.

### Importing many files

These import in the background, and take the same permissions. People only see their own imports.

| Request                                 | Does                                                                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/media/import-jobs`           | Starts one, and answers before the files are there. Gives 409 if other imports have all of the files                                                                               |
| `GET /api/media/import-jobs`            | Gives the latest 100                                                                                                                                                               |
| `GET /api/media/import-jobs/<id>`       | Gives its `state`, and how many files it has in `total`, `imported` and `failed`                                                                                                   |
| `GET /api/media/import-jobs/<id>/files` | Gives each file with its `state`, and its `entityRef` or a `message`. `state` filters, `limit` is 200 by default and at most 1000, and `nextAfter` is the `after` of the next page |
| `POST /api/media/import-jobs/<id>/stop` | Stops it after the file that it is at                                                                                                                                              |

```json
{
  "bucket": "resource:default/raw-footage",
  "files": [
    { "path": "2026/beach.mov", "title": "Beach at dawn" },
    { "path": "2026/pier.mov", "title": "Pier", "capturedAt": "2026-07-04" }
  ],
  "details": { "tags": ["drone"] },
  "sharing": { "owner": "group:default/studio" },
  "workflows": ["proxy"]
}
```

- It has at most 5000 files. Each can have a `title`, `capturedAt` and `relatedTo`, and the rest is for all.
- `workflows` run besides the [automatic ones](#automatic-workflows), once the catalog has the asset. They have to be
  ones that the user can run on new assets.
- Permissions are checked when it starts, and not again for each file.
- A file that another import still has to do is left out.
- Imports are in the plugin's database. If Backstage restarts, one goes on where it was after some minutes. They are
  deleted after 30 days.
- Each start is in the audit log as `asset-import-job`, and each file as `asset-import`.

### Scanning for files

A scan looks for media files that no asset has, in a bucket or mounted file system that files can be imported
from. It takes the same permissions as importing, and the user has to see the bucket in the catalog. They
also see the scans of others.

| Request                           | Does                                                                                                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/media/scans`           | Starts one, with `bucket` and maybe `folder`, which ends in `/`. Gives the one that is running for the same folder, if there is one                   |
| `GET /api/media/scans`            | Gives the latest 100                                                                                                                                  |
| `GET /api/media/scans/<id>`       | Gives its `state`, and how many files it has `seen` and `found`                                                                                       |
| `GET /api/media/scans/<id>/files` | Gives what it found, by path. `type` and `search` filter, `limit` is 200 by default and at most 1000, and `nextAfter` is the `after` of the next page |
| `POST /api/media/scans/<id>/stop` | Stops it, and keeps what it found                                                                                                                     |

- A file is left out if any asset has it, in any role and by any name of its store. That also goes for assets
  that the user can't see, as they would import the file twice otherwise.
- Hidden files, `@eaDir` and `#recycle` are left out, and so is `assets/` in the
  [default buckets](../media-node/README.md#default-buckets) and the places that storage locations name, where Backstage puts what it makes.
- It only goes by names. A copy of a file that an asset has is found too.
- It lists all files in the folder, 1000 at a time. For a large bucket, the provider bills these requests.
- Scans are in the plugin's database, which it needs also without Temporal. If Backstage restarts, a scan goes on where
  it was after some minutes. A new scan of a folder replaces the one before, and after 30 days they are deleted.
- Each start is in the audit log as `asset-scan`.

### Workflows of an asset

`GET /api/media/workflows/<namespace>/<name>` gives those that the user may run, each with its
last `run`. `POST /api/media/workflows/<namespace>/<name>/<id>` starts one, and gives 409 if it
is running for the asset already.

### Runs of all assets

`GET /api/media/workflow-runs` gives the latest runs, for the assets that the user may see
and has `media.asset.update` for. `temporal` says where a run is in Temporal, for those with
`temporal.workflow.read`.

`GET /api/media/workflow-runs/<namespace>/<name>` gives those of one asset, to those with
`media.asset.update` for it.

For both, `limit` is 50 by default and at most 1000, and `hasMore` says whether there are older
ones. The list for all assets only looks at the latest 5000 runs.

The database keeps every run, and how it ended. A task asks Temporal for that every 10 minutes,
as Temporal forgets runs when its retention period is over. A run is left out for as long as
that isn't known, and after 30 days Backstage stops asking.

### Default buckets

`GET /api/media/storage` gives the entity refs in `media.defaults`, and those of the mounted
file systems with whether they can be read, to everyone who is signed in.

### Storage usage

`GET /api/media/storage/usage` gives how many files the assets have in each storage location, and
their size and estimated cost. It only counts the assets that the user may see. The sizes are those in
`spec.files`, so it doesn't ask the buckets. Costs need the permission `storage.usage.read`, and go by
the default storage class of the bucket and [`storage.prices`](../storage-node/README.md#configuration).

### From a browser

`<video>`, `<audio>` and `<img>` can't send a token, so they use the user cookie. Get it
first from `/api/media/.backstage/auth/v1/cookie`, such as with
`CookieAuthRefreshProvider` of `@backstage/plugin-auth-react`.

After the redirect, a browser asks the bucket itself for the rest of the file. **When the
signed URL expires, seeking fails**, with `error.code` 2 in Chromium. Load the file from
Backstage again then, and go back to the same time.

## Templates and AI agents

These actions are in Backstage's actions registry. Software templates and MCP
clients can use them once `media` is a plugin source:

```yaml
backend:
  actions:
    pluginSources:
      - media
```

| Action                       | Input                | Does                                                                                  |
| ---------------------------- | -------------------- | ------------------------------------------------------------------------------------- |
| `media:list-asset-workflows` | `asset`              | Lists the [workflows](#workflows) that the user may run on it, each with its last run |
| `media:run-asset-workflow`   | `workflow`, `assets` | Starts one on up to 50 assets                                                         |

- `asset` and `assets` are entity refs. The kind and the namespace `default` can be left out.
- They run as the user who started the template or signed in to the MCP client, with the same
  checks and audit events as the API. A static token is not a user, so it can't use them.
- `run-asset-workflow` tries every asset, and returns those that it `started` and those that
  `failed`, with the reason. **It only fails if it could start none.** It doesn't wait for the runs.
- It isn't marked as destructive, as the built-in workflows never change originals. If one of
  your own does, `allow` says who may run it.
- To find assets, agents use the catalog. An asset that the user can't see looks the same as none.

[AI agents](../../docs/ai-agents.md) has how to connect an MCP client. The tools have a dot in their name, such as `media.run-asset-workflow`.

## Safety

- **Access is checked for each request to Backstage**, as the user. A signed URL is
  different: whoever has it can use it until it expires, also after they lose access to
  the asset.
- Only images, audio, video and captions are shown. Anything else is downloaded.
- SVG has a policy that blocks scripts, and so does everything that is downloaded.
- When it serves files, neither the log nor an error has a path, bucket or signed URL in
  it. A redirect does, and so does the name of a download. Editors do see where the YAML is.

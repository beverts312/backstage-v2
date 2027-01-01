# Workflows

A workflow makes something from the files of an asset, such as a smaller copy that browsers can play.
Workflows run in [Temporal](../../temporal/README.md): by themselves on
[imported files](#run-them-automatically), or when someone [starts them](#run-them).

| Workflow           | ID          | For                     | Does                                                                                                                            |
| ------------------ | ----------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Generate proxy     | `proxy`     | Images and video        | Makes `proxy.jpg` (at most 2048 pixels) or `proxy.mp4` (H.264, at most 1280 pixels)                                             |
| Generate thumbnail | `thumbnail` | Images and video        | Makes `thumbnail.jpg` (at most 640 pixels)                                                                                      |
| Extract metadata   | `metadata`  | Images, video and audio | Adds the size, SHA-256, length, codec, camera, exposure, tags, location and so on to the YAML, for the page and to search by it |

> **Extract metadata adds where a photo or video was taken**, if the file says so. Everyone who can see the
> asset sees that. The copies don't have it, but the original does. The same goes for names, copyright,
> keywords and descriptions in the file. It runs on imported files by itself, unless you
> [turn that off](#run-them-automatically), for all files or for a storage location.

**Extract metadata** reads all of the original for its checksum, so it takes a while for big videos. With
the checksum you can:

- Check a download: `shasum -a 256 <file>` has to give the same.
- Find an asset by its file: paste the checksum into the search at `/media`.
- See on the page of an asset which others have the same file, of those that you may see.

Run it again on older assets to add what they don't have yet, such as
[where they were taken](maps.md#where-a-location-comes-from). A location that was set by hand stays.

HEIC and AVIF work. Of DNG there is only metadata, and SVG has no workflows.

## Run them

[Editors of an asset](permissions.md#who-can-do-what-with-an-asset) can start one:

- **On its page**, in the card **Workflows**.
- **For several assets at once:** tick them at `/media`, and choose **Run workflow**. Each asset gets a
  run of its own.
- **When you [import files](index.md#import-files)**, those that aren't automatic. They start once the catalog has
  the new asset.
- **With an [AI agent](../ai-agents.md)**, such as "make thumbnails for the photos that have none", for up
  to 50 assets at a time. Templates can use the
  [same action](../../plugins/media-backend/README.md#templates-and-ai-agents).

The files go to `assets/<name>/` in the [default buckets](storage-locations.md#default-buckets) for
proxies and thumbnails, or in [those of the storage location](storage-locations.md#settings-for-workflows), and
into the YAML of the asset. To run one again replaces only what it made before, also if that is in another
bucket. The old file then stays there. An asset has at most one run of each workflow at a time.

The asset has to be in the namespace `default`, and its YAML where Backstage can change it: the
default entity bucket, or the catalog repo.

## Run them automatically

In this app, all three run by themselves on each file that someone imports, also if the browser is closed
at once. They start within about a minute after the catalog has the asset. To turn one off, or on for your
own workflows:

```yaml
media:
  workflows:
    metadata: { automatic: false }
```

A [storage location](storage-locations.md#settings-for-workflows) can have its own setting, such as to keep it
secret where the photos in one bucket were taken:

```yaml
spec:
  media:
    workflows:
      metadata: { automatic: false }
```

- **Only imports start them.** For assets that are there already, or whose YAML you write yourself, use
  **Run workflow** at `/media`.
- `allow` doesn't limit automatic runs. `enabled: false` turns a workflow off everywhere.
- If Temporal can't be reached, Backstage tries again for a day.
- The media worker does one job at a time by default, so a big import takes a while. A run ends after 48 hours,
  with the time that it waits.

## See how they went

| Where                                     | Shows                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| The card **Workflows** on the asset       | The last run of each workflow                                               |
| The tab **Workflow history** on the asset | Every run on it                                                             |
| The tab **Workflow runs** of `/media`     | The latest runs for all assets that you may edit, also those others started |

Backstage saves how each run ended, so the history stays when Temporal forgets a run. If an asset is
deleted and a new one gets its name, the new one also shows the old runs.

## Set them up

1. Set up [Temporal](../../temporal/README.md) and its
   [media worker](../../temporal/README.md#media-worker). The worker needs no access to your buckets,
   as it reads and writes files through Backstage.
   For files on a NAS, it can
   [read them in place](../../temporal/README.md#read-files-of-a-nas-in-place), which is faster.
2. Set the [default buckets](storage-locations.md#default-buckets).
3. Files over 100 MB, such as proxies of long videos, need a higher limit. This is also the limit for
   uploads in the storage browser:

   ```yaml
   storage:
     maxUploadBytes: 5000000000 # 5 GB
   ```

The three workflows above are then there, without any other settings.

## Limit them, or turn one off

In `media.workflows`, by ID:

```yaml
media:
  workflows:
    proxy:
      allow: [group:default/admins] # users and groups
    thumbnail:
      enabled: false
```

`allow` only takes away: someone in it still has to be an editor of the asset.

## Add your own

Add another ID, with the workflow and task queue of your own Temporal worker:

```yaml
media:
  workflows:
    transcribe:
      title: Transcribe
      description: Writes down what is said.
      workflowType: transcribeWorkflow
      taskQueue: my-queue
      filter: # which assets it is for
        spec.type: { $in: [video, audio] }
```

media-backend has [all settings](../../plugins/media-backend/README.md#workflows), and
[what your worker gets and can send back](../../plugins/media-backend/README.md#your-own-workers).

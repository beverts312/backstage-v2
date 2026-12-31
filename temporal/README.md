# Temporal

[Temporal](https://docs.temporal.io) and a worker that runs jobs for
Backstage. It runs on Apple Silicon Macs and on amd64 Linux with the same
commands, and needs only Docker with Compose.

## Start

```sh
cd temporal
cp .env.example .env # and fill it in
docker compose up -d --build
```

The UI is at <http://localhost:8233>, and Temporal itself at
`localhost:7233`. Neither has a sign-in, so both are only open to this
machine. Don't expose them: whoever can start a workflow can change every repo
the worker's `GITHUB_TOKEN` can.

After pulling new code, run `docker compose up -d --build` again. To stop, run
`docker compose down`; add `-v` to also delete Temporal's data.

### Limits

The worker runs at most `WORKER_JOBS` activities at the same time on each of its two task
queues, and has limits for processors and memory. `.env.example` has the defaults. More
jobs wait in Temporal. But a step that uses a clone waits at most 2 minutes before the
workflow takes the worker for lost and starts over, up to three times in all. If that
happens in a burst of slow jobs, raise `WORKER_JOBS`.

### Only Temporal

To try Temporal in Backstage without the worker for real jobs, start it without
that. `.env` still needs a `GITHUB_TOKEN`, but any text will do:

```sh
docker compose up -d namespace ui
```

Then start the
[sample worker](../plugins/scaffolder-backend-module-temporal/README.md#sample-worker),
the dev backend and a dev app, as in
[plugins/temporal](../plugins/temporal/README.md#development). To run a software
template too, follow
[Try it](../plugins/scaffolder-backend-module-temporal/README.md#try-it).

## Browse in Backstage

Backstage shows the runs and schedules here at `/temporal`; see
[plugins/temporal](../plugins/temporal/README.md). For the production stack in
`deploy/`, on the same machine:

1. Set the tokens and add the settings, as in steps 1 to 3 of
   [Entity refs](#entity-refs). Those also have the connection to Temporal.
2. The group `admins` can now see it. To let others, add them in
   `deploy/local/app-config.local.yaml`. A list there replaces the one in `app-config.yaml`:

   ```yaml
   temporal:
     readers:
       - group:default/engineering
     admins:
       - group:default/admins
       - group:default/platform
   ```

Admins also see inputs and results, and can pause and run schedules. **Running a
schedule does what its workflow does**, such as an import that opens a pull
request.

## Workflows

Run them by hand from the UI (**Start Workflow**), with the task queue
`backstage` and a JSON input, or [from a software template](#from-templates).

### `helloWorldWorkflow`

Returns a greeting and changes nothing. Run it after setup to check that
Temporal and the worker work.

```json
{ "name": "Backstage" }
```

The result is `"Hello, Backstage!"`. Without a name, it greets the world. To
run it from a terminal, in this folder:

```sh
docker compose run --rm --no-deps --entrypoint temporal namespace \
  workflow execute --task-queue backstage --type helloWorldWorkflow \
  --input '{"name":"Backstage"}'
```

### `entityRepoWorkflow`

Clones the GitHub repo of an entity, runs an action in it, publishes what
changed, and deletes the clone, also when it fails or is cancelled.

```json
{
  "entity": "resource:default/github-backstage-v2",
  "action": "write-files",
  "params": { "files": [{ "path": "docs/hello.md", "content": "Hello\n" }] },
  "publish": { "mode": "pull-request", "title": "docs: say hello" }
}
```

| Field        | Meaning                                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity`     | An entity ref (see [Entity refs](#entity-refs)), or a whole entity as JSON                                                                                                  |
| `action`     | One of the actions in `worker/src/actions/registry.ts`                                                                                                                      |
| `params`     | The action's parameters                                                                                                                                                     |
| `baseBranch` | The branch to clone and change. Default: the repo's default branch                                                                                                          |
| `publish`    | `mode` is `pull-request` (default), `push` (to `baseBranch`) or `none`, a dry run that returns the diff summary. `title` and `body` are for the commit and the pull request |

The repo comes from the `github.com/project-slug` annotation, or else a
github.com `backstage.io/source-location`. That covers components and the
catalog's `github-repo` resources alike.

A pull request comes from the branch `backstage/<action>/<workflow id>`.
Running again with the same workflow id replaces that branch and updates its
open pull request.

### `cloudResourcesImportWorkflow`

Runs the [cloud resources importer](../plugins/cloud-resources-import/README.md)
and opens or updates its pull request.

```json
{ "config": "cloudflare", "dryRun": true }
```

`config` is a file in [config/imports](config/imports), without `.yaml`.
Changes to those files apply to the next run, without a restart. `dryRun` returns the totals without a pull
request. `allowMassDelete` skips the limit on deletions. Don't run two imports
of one config at once, as they share a branch.

In `.env`, AWS needs `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`,
Cloudflare needs `CLOUDFLARE_API_TOKEN`, and Google needs
`GOOGLE_CREDENTIALS_FILE`. Add new providers to `providers` in
`worker/src/index.ts`.

To run an import without Temporal, with your own logins, use
`yarn import:cloud google` from the repo root. It shows the changes, and
`--pr` opens the pull request. Run it with `--setup` once first for Google.

### `generateProxyWorkflow`, `generateThumbnailWorkflow`, `extractMetadataWorkflow`

For media assets, on the task queue `media`. Backstage starts these; see
[Media worker](#media-worker). They don't work when started by hand, as only Backstage can
give them access to an asset.

## Media worker

Makes proxies and thumbnails of [media assets](../docs/media/workflows.md) with ffmpeg, and
reads their metadata with exiftool and ffprobe, and their checksum. It has no keys of buckets: it reads and writes files
through Backstage, and only those of an asset while a workflow is running for it.

1. Make a token: `openssl rand -hex 32`.
2. In `deploy/.env`, set `MEDIA_WORKER_TOKEN` to it. The settings of
   [Entity refs](#entity-refs) have to be there.
3. In `temporal/.env`, set the same `MEDIA_WORKER_TOKEN`, `BACKSTAGE_URL` as for entity refs,
   and `COMPOSE_PROFILES=media` (or `media,sherlock` for both).
4. Run `docker compose up -d --build` here, and restart Backstage.

`.env.example` has limits for its time, size, processors and memory.

### Read files of a NAS in place

If `deploy/.env` has `MEDIA_FOLDER` or `MEDIA_FOLDER_DOS`, set the same in `temporal/.env`, and run
`docker compose up -d` here. The worker then reads those files itself, which is faster for big ones.
Results still go through Backstage.

- The log of the worker says `Reading the file in place`, or `Reading the file from Backstage`.
- It only uses a file with the same path, size and time as in Backstage. Otherwise, and for buckets, it
  reads through Backstage.
- On another machine, mount the NAS there too. If its times differ, as they can between SMB and NFS, it
  reads through Backstage.

> **The worker can then read everything in those folders**, and not only the assets that it works on. It
> opens files from anywhere with ffmpeg and exiftool, so a hole in one of them could expose the rest. It
> can't change anything there.

Update Backstage before the worker. An older Backstage refuses metadata that it doesn't know, and the
workflow then fails.

## From templates

Software templates can start workflows with
[`temporal:workflow:start`](../plugins/scaffolder-backend-module-temporal/README.md).
For the production stack in `deploy/`, on the same machine:

1. Set the tokens and add the settings, as in steps 1 to 3 of
   [Entity refs](#entity-refs). Those also have the connection to Temporal. Docker Desktop and Rancher Desktop on a Mac need
   nothing else.
2. `app-config.yaml` allows only `helloWorldWorkflow`. To let templates use others, list
   all of them in `deploy/local/app-config.local.yaml`, which replaces that list:

   ```yaml
   temporal:
     scaffolder:
       allow:
         - namespace: default
           taskQueue: backstage
           workflowType: helloWorldWorkflow
         - namespace: default
           taskQueue: backstage
           workflowType: cloudResourcesImportWorkflow
   ```

Only allow workflows that everyone who can run a template may use.
`entityRepoWorkflow` can change every repo that the worker's `GITHUB_TOKEN` can.

## Profile search

A second worker, in [sherlock-worker](sherlock-worker), looks for usernames on 41 social
sites with [Sherlock](https://github.com/sherlock-project/sherlock). It is for the
contacts plugin, and in Python, as Sherlock is. It asks many sites and reads what they
answer, so it is apart from the other one and has no credentials.

1. In `.env`, set `COMPOSE_PROFILES=sherlock`.
2. Run `docker compose up -d --build`.

Run it from a home network. Sites block data centers and VPNs more.

`findProfilesWorkflow`, on the task queue `sherlock`, changes nothing:

```json
{ "usernames": ["example"], "sites": ["GitHub", "YouTube"] }
```

`usernames` has at most 5. Without `sites`, it searches all those in
[sites.json](sherlock-worker/sherlock_worker/sites.json). The result has every username
and site:

```json
{
  "results": [
    {
      "username": "example",
      "site": "GitHub",
      "status": "found",
      "url": "https://www.github.com/example",
      "reason": null
    },
    {
      "username": "example",
      "site": "YouTube",
      "status": "unknown",
      "url": null,
      "reason": "blocked"
    }
  ]
}
```

- `status` is `found`, `not-found` or `unknown`. For `unknown`, `reason` is `blocked`,
  `failed`, `timeout` or `unsupported-site`, which isn't in `sites.json`.
- **A profile that was found may be someone else's.** It only means that somebody has that
  username.
- One site failing doesn't fail the search. After 5 minutes, sites that haven't answered
  are `unknown`.
- The query `progress` returns how many checks are `done`, and the `total`. The workflow
  can be cancelled.
- Don't put the name of a person in the workflow ID. The usernames and results are in
  Temporal until it deletes the run, and `temporal.admins` can see them.

| Setting in `.env` | Default |                                                                    |
| ----------------- | ------- | ------------------------------------------------------------------ |
| `SHERLOCK_JOBS`   | `10`    | How many sites to check at the same time                           |
| `SHERLOCK_FAKE`   | `false` | `true` returns made-up results, without asking any site. For tests |

The sites are a fixed copy from Sherlock's list, so results only change with a commit. To
update it, run `uv run scripts/update_sites.py` in `sherlock-worker`, and review the
changes. [#388](https://github.com/beverts312/backstage-v2/issues/388) says how the sites
were chosen, and why some are missing.

## Adding jobs

**An action** is enough for one step in one repo. Write a `RepoAction` like
[writeFiles.ts](worker/src/actions/writeFiles.ts) and add it to the registry.
It gets the clone's folder and changes files there; committing and publishing
are done for it. An action can run code from the repo, but that code then runs
next to the worker's tokens, so only do it for repos you trust.

**A workflow** can have more steps. Use `withEntityRepo`:

```ts
export async function upgradeWorkflow(entity: string) {
  return withEntityRepo(
    { entity, name: 'upgrade', publish: { title: 'chore: upgrade' } },
    async repo => {
      const { upgrade, format } = proxyActivities<Activities>(
        checkoutActivityOptions(repo.taskQueue),
      );
      await upgrade({ dir: repo.dir });
      await format({ dir: repo.dir });
    },
  );
}
```

- Use `checkoutActivityOptions(repo.taskQueue)` for every activity that needs
  `repo.dir`. The clone is only on that worker.
- The function starts over from a fresh clone, up to three times in all, if
  the worker goes away or the base branch moves under a direct push. So its
  steps must be fine to repeat.
- Wrap slow activities in `withHeartbeat`, so they can be cancelled.
- Export the workflow from `worker/src/workflows/index.ts`, and add its
  activities to `worker/src/activities/index.ts`.

## Entity refs

To look up entities by ref, the worker needs to reach Backstage. Without that,
pass the whole entity.

1. Make a token: `openssl rand -hex 32`.
2. In `deploy/.env`, set `TEMPORAL_WORKER_TOKEN` to it, and `MEDIA_WORKER_TOKEN` to
   another one. That one is always needed, also without the media worker.
3. Add this to `deploy/local/app-config.local.yaml`; see
   [Deployment](../docs/deployment.md#configuration). The first token can only read
   catalog entities, and the second only work on assets that a workflow is running for:

   ```yaml
   backend:
     auth:
       # A list in another file would replace this one, so other tokens go here too.
       externalAccess:
         - type: static
           options:
             token: ${TEMPORAL_WORKER_TOKEN}
             subject: temporal-worker
           accessRestrictions:
             - plugin: catalog
               permission: catalog.entity.read
         - type: static
           options:
             token: ${MEDIA_WORKER_TOKEN}
             subject: media-worker
           accessRestrictions:
             - plugin: media

   temporal:
     connections:
       - name: local
         # The host, as seen from the Backstage container.
         address: host.docker.internal:7233
         namespaces: [default]
         # Opened by the browser, so these links only work on that machine.
         uiBaseUrl: http://localhost:8233
   ```

4. In `temporal/.env`, set `BACKSTAGE_TOKEN` to the same token, and
   `BACKSTAGE_URL`:
   - Docker Desktop on a Mac, same machine: `http://host.docker.internal:7007`
   - Rancher Desktop on a Mac: `http://host.rancher-desktop.internal:7007`
   - Linux, or another machine: Backstage's public URL. On Linux the worker
     can't reach a port that is only open on `127.0.0.1`, which is how
     `deploy/docker-compose.prod.yml` opens it.

## Development

From the repo root:

```sh
yarn workspace @internal/temporal-worker test
yarn workspace @internal/temporal-worker bundle # what the image runs
```

The tests download a Temporal server. Those of the media worker,
`@internal/temporal-media-worker`, need ffmpeg, exiftool and libheif's programs, as in
[CI](../.github/workflows/ci.yml).

The Sherlock worker needs [uv](https://docs.astral.sh/uv/) instead of Yarn. In
`temporal/sherlock-worker`:

```sh
uv run pytest
uv run ruff check . && uv run ruff format .
SHERLOCK_FAKE=true uv run python -m sherlock_worker # with Temporal on localhost:7233
```

Upgrade the `@temporalio/*` packages together. Upgrade the server with
`TEMPORAL_VERSION` in `docker-compose.yml`, one minor version at a time; the
database is upgraded on the next start.

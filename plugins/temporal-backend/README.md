# temporal-backend

The backend of the Temporal plugin. It lets users browse the self-hosted
[Temporal](https://temporal.io) clusters in the app config.

So far it has namespaces and workflow runs. Schedules and the pages to browse
them are planned in [#138](https://github.com/beverts312/backstage-v2/issues/138).

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-temporal-backend'));
```

[temporal-node](../temporal-node/README.md#configuration) explains how to
connect a cluster. Only the namespaces that are configured there can be
browsed. Without a cluster, the plugin does nothing.

## Permissions

These are basic permissions, so they are for every configured namespace:

| Permission                       | Allows                                                          |
| -------------------------------- | --------------------------------------------------------------- |
| `temporal.namespace.read`        | see namespaces                                                  |
| `temporal.workflow.read`         | see workflow runs, without inputs and results                   |
| `temporal.workflow.payload.read` | see inputs, results, custom memo and the arguments of schedules |
| `temporal.schedule.read`         | see schedules. Not used yet                                     |
| `temporal.schedule.control`      | pause, unpause and trigger schedules. Not used yet              |

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in, and self-hosted Temporal often
has no sign-in of its own. In this repository, nobody has access until they are
listed. Admins have every permission, and readers have the three to read
without payloads:

```yaml
temporal:
  readers:
    - group:default/engineering
  admins:
    - group:default/platform
```

What templates may do is separate. That is in
[`temporal.scaffolder.allow`](../scaffolder-backend-module-temporal/README.md).

## API

| Method and path               | Permission                | Does                                         |
| ----------------------------- | ------------------------- | -------------------------------------------- |
| `GET /namespaces`             | `temporal.namespace.read` | Every cluster, and the configured namespaces |
| `GET /namespaces/{namespace}` | `temporal.namespace.read` | One namespace                                |

A cluster that is down doesn't fail the list. It has an `error`, as do its
namespaces. For one namespace, that is a 503. A namespace that its cluster
doesn't have is a 404, and one that is not configured a 400.

### Workflow runs

These are under `/namespaces/{namespace}/workflows`:

| Path                                      | Permission                       | Does                              |
| ----------------------------------------- | -------------------------------- | --------------------------------- |
| `GET /`                                   | `temporal.workflow.read`         | A page of runs, the latest first  |
| `GET /{workflowId}/runs/{runId}`          | `temporal.workflow.read`         | One run                           |
| `GET /{workflowId}/runs/{runId}/payloads` | `temporal.workflow.payload.read` | Its input, result and custom memo |

- Filter the list with `status` (more than one is fine), `workflowType`,
  `taskQueue`, `scheduleId`, `startedAfter`, `startedBefore`, and `workflowId`,
  which matches the start of the ID. Raw Temporal queries are not possible. A
  value can't have a backslash in it, as Temporal finds nothing for those.
- A page has up to 50 runs, or `limit`, at most 100. Pass its `nextCursor` as
  `cursor` for the next one.
- One run has its pending activities, who started it from which template, and
  why it failed. **Error messages are shown to everyone who may see runs**, so
  workflows should not put secrets in them. Stack traces and error details are
  left out.
- `payloads` is only for users, not other services, and every request is an audit
  event, `temporal.workflow-payload-read`, also a refused one. A payload that
  isn't JSON, or is over 256 KiB, only has its encoding and size.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-temporal-common`.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
runs this plugin with mock users and the permission policy. Alice is a reader:

```sh
docker compose up temporal # in the root of the repository
curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/alice"}' \
  http://localhost:7007/api/temporal/namespaces
```

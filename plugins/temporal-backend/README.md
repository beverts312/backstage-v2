# temporal-backend

The backend of the Temporal plugin. It lets users browse the self-hosted
[Temporal](https://temporal.io) clusters in the app config.

[temporal](../temporal/README.md) has the pages for it.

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
| `temporal.schedule.read`         | see schedules, without their arguments                          |
| `temporal.schedule.control`      | pause, unpause and trigger schedules                            |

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

## Security

- **Who has access**: whatever is configured in `temporal.connections` can be
  browsed by everyone with the permissions. Leave out namespaces that Backstage
  shouldn't show. Don't expose Temporal itself, or its UI, to more people than
  it is meant for: these permissions don't apply there.
- **Secrets**: inputs, results, memos and the arguments of schedules need
  `temporal.workflow.payload.read`. Error messages and the notes on schedules
  don't, so keep secrets out of those.
- **Schedules**: triggering one starts its workflow with all of its worker's
  access, such as to cloud accounts or repositories.
- **Audit events**: every request for payloads, and every pause, unpause and
  trigger, is one, also if it is refused, and also from an [action](#templates-and-ai-agents). Browsing without payloads is not.
- **Not possible**: starting, cancelling or signalling workflows, changing
  schedules in other ways, and raw Temporal queries.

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

### Schedules

These are under `/namespaces/{namespace}/schedules`:

| Path                         | Permission                       | Does                                |
| ---------------------------- | -------------------------------- | ----------------------------------- |
| `GET /`                      | `temporal.schedule.read`         | A page of schedules                 |
| `GET /{scheduleId}`          | `temporal.schedule.read`         | One schedule                        |
| `GET /{scheduleId}/payloads` | `temporal.workflow.payload.read` | Its arguments and memo              |
| `POST /{scheduleId}/pause`   | `temporal.schedule.control`      | Pause it, with an optional `note`   |
| `POST /{scheduleId}/unpause` | `temporal.schedule.control`      | Unpause it, with an optional `note` |
| `POST /{scheduleId}/trigger` | `temporal.schedule.control`      | Run it now, also if it is paused    |

- **Whoever may trigger a schedule starts its workflow**, with everything that
  its worker can change.
- Triggering follows the schedule's own overlap policy. With `skip`, which is
  Temporal's default, nothing starts while a run is active. The response is the
  same, so look at the schedule's `recentRuns` to see whether there is a new one.
- Triggers within the same second only start one run, as Temporal gives them the
  same workflow ID.
- `activeRuns` is always empty for a schedule with `allow-all`, as Temporal doesn't
  keep track of them.
- Pausing and unpausing replace the note on the schedule with who did it, and
  their `note`.
- The list can be a few seconds behind. `GET /{scheduleId}` is up to date.
- `payloads` and the three actions are only for users, not other services. Every
  request is an audit event, also a refused one: `temporal.schedule-payload-read`,
  `temporal.schedule-pause`, `temporal.schedule-unpause` and
  `temporal.schedule-trigger`.

Schedules can't be created, changed or deleted here.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-temporal-common`.

## Templates and AI agents

These actions are in Backstage's actions registry. Software templates and MCP
clients can use them once `temporal` is a plugin source:

```yaml
backend:
  actions:
    pluginSources:
      - temporal
```

| Action                               | Permission                       | Input                                                         |
| ------------------------------------ | -------------------------------- | ------------------------------------------------------------- |
| `temporal:list-namespaces`           | `temporal.namespace.read`        |                                                               |
| `temporal:list-workflow-runs`        | `temporal.workflow.read`         | `namespace`, and the filters, `limit` and `cursor` of the API |
| `temporal:get-workflow-run`          | `temporal.workflow.read`         | `namespace`, `workflowId`, `runId`                            |
| `temporal:get-workflow-run-payloads` | `temporal.workflow.payload.read` | `namespace`, `workflowId`, `runId`                            |
| `temporal:list-schedules`            | `temporal.schedule.read`         | `namespace`, `limit`, `cursor`                                |
| `temporal:get-schedule`              | `temporal.schedule.read`         | `namespace`, `scheduleId`                                     |

- They only read, and return the same as the [API](#api). They run as the user who
  started the template or signed in to the MCP client, with the same permissions.
- **Only `get-workflow-run-payloads` returns inputs and results**, which can have secrets in
  them. It is only for users, not static tokens, and every use is an audit event, also a
  refused one, with the user in its metadata. An AI agent sends what it reads to its model,
  and a template can show it in its output. To switch only this action off:

  ```yaml
  backend:
    actions:
      filter:
        exclude:
          - id: temporal:get-workflow-run-payloads
  ```

- Error messages and notes on schedules are text from elsewhere, which an AI agent reads
  too.

[hue-backend](../hue-backend/README.md#from-an-mcp-client) explains how to
connect an MCP client. The tools have a dot in their name, such as
`temporal.list-workflow-runs`.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
runs this plugin with mock users and the permission policy. Alice is a reader:

```sh
# In another terminal: a Temporal server, and a worker with samples
yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:temporal

curl -H 'Authorization: Bearer mock-user-token:{"sub":"user:default/alice"}' \
  http://localhost:7007/api/temporal/namespaces
```

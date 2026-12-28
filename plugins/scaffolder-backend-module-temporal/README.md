# scaffolder-backend-module-temporal

Scaffolder actions that let software templates start
[Temporal](https://temporal.io) workflows. Actions that wait for, signal, query
and update workflows are planned in
[#138](https://github.com/beverts312/backstage-v2/issues/138).

## Setup

Add the module to the backend:

```ts
backend.add(
  import('@beverts312/backstage-plugin-scaffolder-backend-module-temporal'),
);
```

Then configure a connection, as in
[temporal-node](../temporal-node/README.md#configuration), and the workflows
that templates may use, as in [Access policy](#access-policy).

## `temporal:workflow:start`

Starts a workflow and goes on without waiting for its result.

```yaml
steps:
  - id: provision
    name: Start provisioning
    action: temporal:workflow:start
    input:
      namespace: default
      taskQueue: infra
      workflowType: provisionBucket
      args:
        - name: ${{ parameters.name }}
output:
  links:
    - title: Follow it in Temporal
      url: ${{ steps.provision.output.url }}
```

| Input                                    | Meaning                                                                                                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `namespace`, `taskQueue`, `workflowType` | The workflow to start. Required                                                                                                                                              |
| `args`                                   | A list of the workflow's arguments. Default: none                                                                                                                            |
| `workflowId`                             | Default: made from the task, the step and the input                                                                                                                          |
| `memo`                                   | Extra information to show with the workflow                                                                                                                                  |
| `searchAttributes`                       | Values by name. The attributes must exist in the namespace                                                                                                                   |
| `workflowExecutionTimeout`               | Stops the workflow after this time, such as `1 hour`. Default: no limit                                                                                                      |
| `idReusePolicy`                          | When to run again if a workflow with this ID has ended. `ALLOW_DUPLICATE_FAILED_ONLY` (default): if it didn't complete. `ALLOW_DUPLICATE`: always. `REJECT_DUPLICATE`: never |

The outputs are `workflowId`, `runId` and `url`, a link to the Temporal UI. There
is no `url` if the connection has no `uiBaseUrl`.

**Retries don't start a workflow twice.** If the step runs again, it uses the
workflow that is running or has completed. Two cases need a `workflowId` of your
own:

- `each` over equal items, which would share one workflow. Add `${{ each.key }}`.
- Input that changes between attempts, such as the time.

With your own `workflowId`, a later task with the same ID also gets the existing
workflow. The step fails if that has another type, or isn't allowed.

A dry run checks the input and the access policy, but doesn't contact Temporal.
The task log has the size of the input and not the input itself. The input is
readable in the Temporal UI, so don't pass secrets to a workflow.

[Task recovery, cancellation and long waits](docs/task-recovery.md) records how the
actions behave when a task is retried, recovered or cancelled.

## Access policy

Backstage starts every workflow with the same Temporal connection, so what
templates may use is limited in the app config.

```yaml
temporal:
  scaffolder:
    allow:
      - namespace: default
        taskQueue: infra
        workflowType: provision*
      - namespace: onboarding # every task queue and workflow type in it
    maxInputBytes: 262144 # the default
    auditSearchAttributes: false # the default
```

- **`allow`**: a workflow needs one rule that matches its namespace, task queue
  and type. Without rules, templates can't use any. `*` stands for any text, and
  upper and lower case are different.
- **`maxInputBytes`**: the most data a step may send to a workflow, as JSON.

The rules are about templates, not users: anyone who may run a template can start
the workflows it uses. Workers should still check their input.

### Who started a workflow

Every workflow gets these memo fields, which a template can't set itself:

| Field                   | Value                                                                |
| ----------------------- | -------------------------------------------------------------------- |
| `backstage.initiatedBy` | The user who ran the template. Not set if a service started the task |
| `backstage.template`    | The template                                                         |
| `backstage.taskId`      | The scaffolder task                                                  |

Memos can't be searched. To find workflows by user or template in the Temporal
UI, add two search attributes to every namespace that templates use, and then
set `auditSearchAttributes` to `true`:

```sh
temporal operator search-attribute create --namespace default \
  --name BackstageInitiatedBy --type Keyword \
  --name BackstageTemplate --type Keyword
```

In that order, as Temporal refuses workflows with search attributes it doesn't
know.

## Sample worker

This starts it with a Temporal server of its own, from the repo root:

```sh
yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:temporal
```

The server is at `localhost:7233`, and its UI at <http://localhost:8233>. It
forgets everything when it stops. The first start downloads the Temporal CLI; to
use one you have, set `TEMPORAL_CLI_PATH` to it.

To use a server that is already running, such as the one in
[temporal](../../temporal/README.md), run `dev:worker` instead.

It listens on the task queue `backstage-samples` in the namespace `default`, so
it doesn't mix with the real worker's `backstage` queue on the same server. Set
`TEMPORAL_ADDRESS` or `TEMPORAL_NAMESPACE` to use another server. Restart it
after changing its code.

It creates a schedule, `sample-greeting`, that runs `greet` at 9:00 UTC on
weekdays, and once when it is created. It leaves a schedule with that ID alone if
there is one. Delete it when you no longer need it, as it stays on the server
without the worker:

```sh
temporal schedule delete --schedule-id sample-greeting
```

To try it from a template, start the [dev backend](../../packages/dev-backend)
and a dev app with the scaffolder, such as `yarn start` in `plugins/govee`. Then
run **Greet with Temporal** at `/create`.

| Workflow        | Input                       | What it does                                                                                                                |
| --------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `greet`         | `{ name? }`                 | Returns a greeting right away                                                                                               |
| `provision`     | `{ name, secondsPerStep? }` | Runs three slow steps, a minute in all. The `progress` query returns `{ completed, total, current }`. Can be cancelled      |
| `awaitApproval` | none                        | Waits for an `approve` or `reject` signal, with an optional `{ by, comment }`, and returns the decision. Fails after a day  |
| `rename`        | `{ name }`                  | The `rename` update takes a new name and rejects an empty one. Returns the last name on a `finish` signal, or after an hour |

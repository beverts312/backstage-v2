# scaffolder-backend-module-temporal

Scaffolder actions that let software templates start
[Temporal](https://temporal.io) workflows, wait for their result, and signal, query
and update them.

| Action                                                                  | Does                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------- |
| [`temporal:workflow:start`](#temporalworkflowstart)                     | Starts a workflow                                   |
| [`temporal:workflow:execute`](#temporalworkflowexecute)                 | Starts a workflow and waits for its result          |
| [`temporal:workflow:signal`](#temporalworkflowsignal)                   | Sends a signal                                      |
| [`temporal:workflow:signalWithStart`](#temporalworkflowsignalwithstart) | Sends a signal, and starts the workflow if needed   |
| [`temporal:workflow:query`](#temporalworkflowquery)                     | Asks a workflow for something, without changing it  |
| [`temporal:workflow:update`](#temporalworkflowupdate)                   | Changes a running workflow and waits for the result |

## Try it

From nothing to a finished template, on your machine. You need Docker with
Compose, and this repo with `yarn install` done. Run each command from the root of
the repo.

1. Start Temporal. It needs a `.env`, in which the example values will do:

   ```sh
   cp -n temporal/.env.example temporal/.env
   GITHUB_TOKEN=none docker compose --project-directory temporal up -d namespace ui
   ```

2. Start the sample worker, the dev backend and a dev app, each in its own
   terminal:

   ```sh
   yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:worker
   yarn workspace dev-backend start
   yarn workspace @beverts312/backstage-plugin-temporal start
   ```

3. Open <http://localhost:3000/create> and sign in as **Alice Owner**. Choose
   **Greet with Temporal**, then **Review** and **Create**.

The task shows the greeting, and links to the workflow in the Temporal UI. Without
Docker, skip step 1 and run `dev:temporal` in place of `dev:worker`, which also
starts a [Temporal server](#sample-worker).

To stop Temporal, run `docker compose --project-directory temporal down` with the
same `GITHUB_TOKEN=none`. Add `-v` to delete its data too.

### Example templates

These are in [the dev backend](../../packages/dev-backend/examples), to copy from:

| Template                              | Shows                                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| **Greet with Temporal**               | `execute`, and its result in the task's output                                      |
| **Provision with Temporal**           | `execute` with a `progressQuery`, for the progress in the task log                  |
| **Check provisioning with Temporal**  | `query`, with the ID of a workflow                                                  |
| **Ask for an approval with Temporal** | `start`, for a workflow that waits                                                  |
| **Approve with Temporal**             | `signal`, to approve or reject that                                                 |
| **Run a Temporal workflow**           | `start`, with the [workflow picker](../scaffolder-temporal/README.md) for its input |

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

To let users pick the workflow, use the `TemporalWorkflowPicker` field of
[scaffolder-temporal](../scaffolder-temporal/README.md).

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

## `temporal:workflow:execute`

Starts a workflow, or joins the one with the same ID, and waits for its result.

```yaml
steps:
  - id: provision
    name: Provision the bucket
    action: temporal:workflow:execute
    input:
      namespace: default
      taskQueue: infra
      workflowType: provisionBucket
      args:
        - name: ${{ parameters.name }}
      timeout: 5m
output:
  text:
    - title: Bucket
      content: ${{ steps.provision.output.result.arn }}
```

It has the inputs and outputs of `temporal:workflow:start`, and these:

| Input              | Meaning                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `timeout`          | How long to wait, such as `30m`. Default: `10m`                                                    |
| `progressQuery`    | A query of the workflow. What it returns is written to the task log when it changes. Default: none |
| `progressInterval` | How often to send that query, at least a second apart. Default: `10s`                              |
| `cancelOnAbort`    | Whether cancelling the task cancels the workflow, also one that it joined. Default: `true`         |

The extra output is `result`, what the workflow returned. A dry run has none.

- **The step fails if the workflow does**, with the reason that Temporal has and
  its causes.
- **After the timeout the step fails, but the workflow goes on.** The error links
  to it. A retry of the task joins it again, and waits for as long again. To stop
  the workflow itself after some time, set `workflowExecutionTimeout`.
- **Everyone who can see the task can see the result and the progress**, so they
  shouldn't have secrets in them.
- **For anything that takes hours, use `temporal:workflow:start`.** A waiting task
  takes one of the backend's 10 slots for tasks.
- **A retry right after a cancelled task can fail once more**, as it can join the
  workflow while that is still stopping.
- Each progress message in the log is cut off after 1,000 characters.
- If the workflow continues as new, the step waits for the last run, but only
  shows the progress of the first.

## `temporal:workflow:signal`

Sends a signal to a workflow that is running.

```yaml
steps:
  - id: approve
    name: Approve
    action: temporal:workflow:signal
    input:
      namespace: default
      workflowId: ${{ parameters.workflowId }}
      signalName: approve
      args:
        - by: ${{ user.ref }}
```

| Input                                   | Meaning                                         |
| --------------------------------------- | ----------------------------------------------- |
| `namespace`, `workflowId`, `signalName` | What to send, and where. Required               |
| `runId`                                 | Default: the latest run                         |
| `args`                                  | A list of the signal's arguments. Default: none |

The outputs are the same as for `temporal:workflow:start`.

- **Anyone who may run the template can signal every workflow that the
  [access policy](#access-policy) allows**, if they can fill in the ID. Send
  `${{ user.ref }}` along, and let the workflow decide what that user may do.
- The step fails if the workflow has ended, but not if it doesn't know the
  signal. Temporal accepts any name.
- A dry run doesn't check whether the workflow exists or is allowed.

## `temporal:workflow:signalWithStart`

Sends a signal to a workflow, and starts the workflow with it if it isn't
running. It has the inputs and outputs of `temporal:workflow:start`, and
`signalName` (required) and `signalArgs`.

This is for one workflow that collects signals from many tasks, so set a
`workflowId`. Also set `idReusePolicy` to `ALLOW_DUPLICATE` if it should start
again after it has completed. Otherwise the step fails then.

```yaml
steps:
  - id: order
    name: Add to the team's order
    action: temporal:workflow:signalWithStart
    input:
      namespace: default
      taskQueue: orders
      workflowType: teamOrder
      workflowId: order-${{ parameters.team }}
      idReusePolicy: ALLOW_DUPLICATE
      signalName: addItem
      signalArgs:
        - ${{ parameters.item }}
```

## `temporal:workflow:query`

Queries a workflow, also one that has ended, and outputs the `result`. Its worker
has to be running, and to answer within 10 seconds.

```yaml
steps:
  - id: progress
    name: Get the progress
    action: temporal:workflow:query
    input:
      namespace: default
      workflowId: ${{ parameters.workflowId }}
      queryName: progress
```

It also takes a `runId` (default: the latest run) and `args`.

## `temporal:workflow:update`

Sends an update to a running workflow, waits, and outputs the `result`. If the
workflow's validator refuses the update, the step fails with its message.

```yaml
steps:
  - id: rename
    name: Rename
    action: temporal:workflow:update
    input:
      namespace: default
      workflowId: ${{ parameters.workflowId }}
      updateName: rename
      args:
        - ${{ parameters.name }}
```

| Input                                   | Meaning                                                      |
| --------------------------------------- | ------------------------------------------------------------ |
| `namespace`, `workflowId`, `updateName` | What to send, and where. Required. It goes to the latest run |
| `args`                                  | A list of the update's arguments. Default: none              |
| `updateId`                              | Default: made from the task, the step and the input          |
| `timeout`                               | How long to wait, such as `30m`. Default: `10m`              |

- **Temporal runs an update with the same ID once**, and gives a retry the result
  of the first time. That is also so if the update failed after the workflow had
  accepted it. Set an `updateId` of your own for `each` over equal items.
- **An update can't be cancelled.** After the timeout, or if the task is cancelled,
  it may still happen.

For both actions, who may use them is as for `temporal:workflow:signal`, everyone
who can see the task can see the result, and a dry run has no result.

## Retries and cancelled tasks

A retry of a task doesn't repeat a signal that an earlier attempt sent to the same
run. If the backend stops at the very moment of sending, it can still arrive
twice, so handle that in the workflow where it matters.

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

## Security

- **Templates are the only limit on users.** Backstage starts and changes
  workflows as itself, not as the user. Anyone who may run a template can do what
  it does, in every workflow that the [access policy](#access-policy) allows.
- **Allow as little as you can.** Name the task queue and workflow types. Give
  workflows that change much a namespace or task queue that templates can't use.
- **Limit who can add templates**, as they can use everything the policy allows.
  Limit who can run them with the scaffolder's permissions.
- **Treat what a template sends as untrusted.** Workflows have to check their
  input, and signals. `by: ${{ user.ref }}` in a signal is only as good as the
  templates that can send it.
- **Don't send secrets.** Inputs and results are readable in Temporal and its UI,
  and results and progress in the scaffolder task. The actions never log inputs.
- **Protect Temporal itself**: use mTLS for a cluster on another machine; see
  [temporal-node](../temporal-node/README.md#security).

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

To use it from a template, see [Try it](#try-it).

| Workflow        | Input                       | What it does                                                                                                                |
| --------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `greet`         | `{ name? }`                 | Returns a greeting right away                                                                                               |
| `provision`     | `{ name, secondsPerStep? }` | Runs three slow steps, a minute in all. The `progress` query returns `{ completed, total, current }`. Can be cancelled      |
| `awaitApproval` | none                        | Waits for an `approve` or `reject` signal, with an optional `{ by, comment }`, and returns the decision. Fails after a day  |
| `rename`        | `{ name }`                  | The `rename` update takes a new name and rejects an empty one. Returns the last name on a `finish` signal, or after an hour |

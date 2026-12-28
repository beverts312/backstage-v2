# scaffolder-backend-module-temporal

Scaffolder actions that let software templates start and talk to
[Temporal](https://temporal.io) workflows. The actions aren't built yet; see
[#138](https://github.com/beverts312/backstage-v2/issues/138). So far there is
a sample worker to develop and test them against.

[Task recovery, cancellation and long waits](docs/task-recovery.md) records how the
actions will behave when a task is retried, recovered or cancelled.

## Access policy

Backstage starts every workflow with the same Temporal connection, so what
templates may use is limited in the app config. The actions apply this once they
are built.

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

It needs a Temporal server on `localhost:7233`. Start the one in
[temporal](../../temporal/README.md), then run this from the repo root:

```sh
yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:worker
```

It listens on the task queue `backstage-samples` in the namespace `default`, so
it doesn't mix with the real worker's `backstage` queue on the same server. Set
`TEMPORAL_ADDRESS` or `TEMPORAL_NAMESPACE` to use another server. Restart it
after changing its code.

| Workflow        | Input                       | What it does                                                                                                                |
| --------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `greet`         | `{ name? }`                 | Returns a greeting right away                                                                                               |
| `provision`     | `{ name, secondsPerStep? }` | Runs three slow steps, a minute in all. The `progress` query returns `{ completed, total, current }`. Can be cancelled      |
| `awaitApproval` | none                        | Waits for an `approve` or `reject` signal, with an optional `{ by, comment }`, and returns the decision. Fails after a day  |
| `rename`        | `{ name }`                  | The `rename` update takes a new name and rejects an empty one. Returns the last name on a `finish` signal, or after an hour |

# @beverts312/backstage-plugin-scaffolder-temporal

A field for software templates that picks a [Temporal](https://temporal.io)
workflow: first a worker from the catalog, and then one of its workflow types.
Built on the new frontend system.

![The field in a template](docs/picker.png)

What it returns goes straight into the
[`temporal:*` actions](../scaffolder-backend-module-temporal/README.md).

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-scaffolder-temporal
```

With `app.packages: all`, that is all. Otherwise add the plugin to the app:

```ts
import scaffolderTemporalPlugin from '@beverts312/backstage-plugin-scaffolder-temporal';

export default createApp({
  features: [scaffolderTemporalPlugin],
});
```

## Worker annotations

The field offers `Component` entities that say which worker they run:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: infra-worker
  annotations:
    temporal.io/namespace: default
    temporal.io/task-queue: infra
    temporal.io/workflow-types: provisionDatabase, rotateSecrets
spec:
  type: worker
  lifecycle: production
  owner: group:default/platform
```

| Annotation                   | Value                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `temporal.io/namespace`      | The Temporal namespace                                                       |
| `temporal.io/task-queue`     | The task queue that the worker listens on                                    |
| `temporal.io/workflow-types` | The names of its workflows, with commas. Only list those that templates need |

All three are required, or the worker isn't offered. Nothing compares them with
the real worker, so keep them up to date. An entity can describe one task queue.

In code, use `getTemporalWorker(entity)` and the constants from
[temporal-common](../temporal-common/README.md).

## `TemporalWorkflowPicker`

```yaml
parameters:
  - title: Workflow
    required: [workflow]
    properties:
      workflow:
        title: Workflow
        type: object
        ui:field: TemporalWorkflowPicker
        ui:options:
          allowedWorkflowTypes: [provisionDatabase, rotateSecrets]
steps:
  - id: start
    name: Start the workflow
    action: temporal:workflow:start
    input:
      namespace: ${{ parameters.workflow.namespace }}
      taskQueue: ${{ parameters.workflow.taskQueue }}
      workflowType: ${{ parameters.workflow.workflowType }}
```

The value is `{ namespace, taskQueue, workflowType }`. If the field isn't
required and nothing was picked, it is `{}`.

| Option                 | Meaning                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `namespace`            | Only offer workers in this Temporal namespace                                        |
| `worker`               | Use this entity, such as `component:default/infra-worker`, and don't ask for another |
| `allowedWorkflowTypes` | Only offer these workflow types, by their exact names. Default: all of the worker    |

A required field picks the only worker, and its only workflow type, by itself.

The field only picks the workflow. The template has to ask for its arguments, so
use `allowedWorkflowTypes` for workflows that take the same ones.

To try the options, open the **Custom Field Explorer** in the template editor.

## Security

**These options are not access control.** They only change what the form shows, and
someone can send a task with other values. What templates may use is up to
[`temporal.scaffolder.allow`](../scaffolder-backend-module-temporal/README.md#access-policy)
in the app config, which the backend checks. The field also doesn't know those
rules, so it can offer a workflow that the task is then refused.

## Development

The dev app of [plugins/temporal](../temporal/README.md#development) has this
field. Open `/create` there and choose **Run a Temporal workflow**.

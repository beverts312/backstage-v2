# @beverts312/backstage-plugin-temporal

Browse [Temporal](https://temporal.io) in Backstage: namespaces, and the
workflow runs and schedules in them. Built on the new frontend system.

![Workflow runs](docs/workflows.png)

- `/temporal` lists the namespaces from `temporal.connections`. If there is only
  one, it opens that.
- A namespace has its **workflow runs**, with filters for the status, workflow
  type, ID, task queue, schedule and start time. The filters and page are in the
  URL, so you can share what you see.
- A **run** has its status, why it failed, the activities it is waiting for, and
  who started it from which software template. Its input, result and memo only
  show to users with `temporal.workflow.payload.read`, and are loaded when they
  are opened, which is an audit event. For the event history, use **Open in
  Temporal**.
- Its **schedules** are in the other tab: when they run, whether they are paused,
  and their last and next run. A schedule's page links to the runs it started.
- Users with `temporal.schedule.control` can **pause**, **unpause** and **run** a
  schedule there, after a confirmation. **Run now** starts real work, also if the
  schedule is paused. It follows the schedule's overlap policy, so it may not
  start anything while another run is active; it says so if it sees no new run.

![A workflow run](docs/run.png)

![A schedule](docs/schedule.png)

The pages don't update by themselves: use **Refresh**.

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-temporal
yarn --cwd packages/backend add @beverts312/backstage-plugin-temporal-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-temporal-backend'));
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically. The app in this repository has all of this.

See [temporal-backend](../temporal-backend/README.md) for connecting to Temporal
and for who may see what. The page and its sidebar item show for everyone, but
without `temporal.namespace.read` it only says that you have no access.

To rename or move the page:

```yaml
app:
  extensions:
    - page:temporal:
        config:
          path: /workflows
          title: Workflows
```

## Development

Start each of these from the root of the repository, in its own terminal:

1. A Temporal server, such as `temporal server start-dev`.
2. `yarn workspace dev-backend start`
3. Optionally the
   [sample worker](../scaffolder-backend-module-temporal/README.md#sample-worker),
   for runs that finish.
4. `yarn workspace @beverts312/backstage-plugin-temporal start`

Then open <http://localhost:3000/temporal> and pick a user: an admin, a reader, or
one without access. Add `?switch-user` to pick another.

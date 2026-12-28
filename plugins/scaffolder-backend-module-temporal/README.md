# scaffolder-backend-module-temporal

Scaffolder actions that let software templates start and talk to
[Temporal](https://temporal.io) workflows. The actions aren't built yet; see
[#138](https://github.com/beverts312/backstage-v2/issues/138). So far there is
a sample worker to develop and test them against.

[Task recovery, cancellation and long waits](docs/task-recovery.md) records how the
actions will behave when a task is retried, recovered or cancelled.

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

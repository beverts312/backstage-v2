# Task recovery, cancellation and long waits

Decision record for [#131](https://github.com/beverts312/backstage-v2/issues/131).
The `temporal:*` actions follow it.

## Decisions

1. **The default workflow ID is `backstage-<taskId>-<stepId>-<hash>`**, where
   the hash is the first characters of a SHA-256 of the step's namespace, task
   queue, workflow type and arguments.
2. **Start with conflict policy `USE_EXISTING` and reuse policy
   `ALLOW_DUPLICATE_FAILED_ONLY`.** If Temporal answers that the workflow has
   already started, attach to it. So a step that runs again joins a running
   workflow, takes the result of a completed one, and starts again after a
   failed, cancelled, terminated or timed out one.
3. **Don't use `ctx.checkpoint` to start.** The ID and the policies already prevent
   duplicates, and a checkpoint ties a retry to the run that failed.
4. **`execute` cancels the workflow when `ctx.signal` aborts**, unless
   `cancelOnAbort` is false. It checks the signal before it starts, and removes
   its listener when the step ends. It fails the step without waiting for the
   workflow to finish cancelling, so a retry right after that can still join the
   cancelled run and fail once more.
5. **`execute` waits 10 minutes by default.** For anything that takes hours, use
   `start`, link to the Temporal UI and let the workflow notify people.
6. **Signals do use `ctx.checkpoint`**
   ([#134](https://github.com/beverts312/backstage-v2/issues/134)). Temporal
   delivers a repeated signal again, and refuses one for a workflow that has ended,
   which would make a retry fail. The key has a hash of the run ID and the signal,
   so a new run gets the signal too.
7. **Updates have a default ID like that of workflows**
   ([#135](https://github.com/beverts312/backstage-v2/issues/135)), and no
   checkpoint. Temporal keeps the result for an update ID. In a test with server
   1.29.1, sending it again returned the same result, also after the workflow had
   ended.

This changes decision 3 of the epic,
[#138](https://github.com/beverts312/backstage-v2/issues/138), and the
checkpoint in [#132](https://github.com/beverts312/backstage-v2/issues/132).

### What authors need to know

- **`each` with equal items:** iterations with the same input share a workflow.
  Set `workflowId` with `${{ each.key }}` in it to keep them apart.
- **Inputs that change between attempts**, such as a time or a new token, give
  a new ID, and so a second workflow. Set `workflowId` for those too.
- **Their own `workflowId`:** a later task with the same ID gets the result of
  the completed workflow instead of a new run. Set `idReusePolicy` to
  `ALLOW_DUPLICATE` to run it again.
- **Retention:** Temporal forgets a completed workflow after the namespace's
  retention period. A retry after that starts it again.

## Findings

Tested with `@backstage/plugin-scaffolder-backend` 4.3.1, Temporal server 1.29.1
and the [sample worker](../README.md#sample-worker). A throwaway action started
a workflow and waited for it, while a script killed, cancelled or retried.

### Recovery after a crash

| `scaffolder.taskRecovery.enabled` | What happens to a task whose backend stops                                                                                                                             |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `true`                            | Another run picks it up. Completed steps are skipped, and the interrupted step runs again from the top                                                                 |
| `false`, the default              | It stays `processing`, and a retry is refused with a 409. From the source: a cleanup job closes it once it has had no heartbeat for `scaffolder.taskTimeout`, 24 hours |

The workflow keeps running in both cases. With recovery on, tasks resumed about
10 seconds after the restart. That is how often the scaffolder looks for them,
and it also waits for `staleTimeout` (30 seconds by default, 5 in the test).

### Checkpoints

- **A retry reads them even with recovery off.** The setting only controls
  automatic recovery and skipping completed steps.
- **A crash can come after the start but before the checkpoint is saved.** The
  step then starts the workflow a second time. A fixed ID with `USE_EXISTING`
  returned the same run.
- **They tie a retry to a failed run.** After the workflow failed, retrying the
  task read the old run from the checkpoint and failed again at once.
- **All iterations of an `each` step share them.** The key has the step's ID but
  not the iteration. After a crash in the second iteration, the first one got
  the second one's result.

### Workflow IDs

`backstage-<taskId>-<stepId>` stays the same across recovery and retries, as both
keep the task's ID. It isn't enough for `each`, where every iteration has the
same step ID:

- When the first workflow was still running, the second iteration joined it, so
  only one of the two was started.
- When it had completed, and with `ALLOW_DUPLICATE_FAILED_ONLY`, the second
  iteration got the first one's result.

With the hash, both ran and got their own results.

### The decisions, tested together

Without a checkpoint, and with the hash and both policies:

| Case                                           | Result                                                |
| ---------------------------------------------- | ----------------------------------------------------- |
| Crash right after the start, then recovery     | Joined the running workflow                           |
| Workflow failed, then the task was retried     | New run, which completed                              |
| A later step failed, then the task was retried | The earlier step took the completed workflow's result |
| Crash in the second `each` iteration           | Each iteration got its own workflow back              |
| Task cancelled, then retried                   | Workflow cancelled, then a new run, which completed   |

### Cancellation

- **Cancelling a task aborts `ctx.signal`**, in under a second in the test. From
  the source: the scaffolder checks for it every second.
- **The signal belongs to the task, not the step.** A listener from an earlier,
  completed step was called too.
- **The task ends as `failed`** when the action throws after a cancel, as it does
  when the workflow it waits for is cancelled.
- **Stopping the backend doesn't abort it.** On SIGTERM the process exited at
  once, and the workflow kept running. That is what we want, as a recovered task
  can join it.

### Long waits

These come from the source, not from a test:

- **Steps have no time limit.** `scaffolder.taskTimeout` counts from the last
  heartbeat, and a running task sends one every second. `execute` needs its own
  timeout.
- **A waiting task takes one of the backend's 10 slots**
  (`scaffolder.concurrentTasksLimit`). Ten long waits would block every other
  template, which is why the default is short.

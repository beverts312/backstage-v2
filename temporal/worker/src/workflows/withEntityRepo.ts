import type { Entity } from '@backstage/catalog-model';
import {
  ActivityCancellationType,
  ActivityFailure,
  ActivityOptions,
  ApplicationFailure,
  CancellationScope,
  TimeoutFailure,
  log,
  proxyActivities,
  uuid4,
} from '@temporalio/workflow';
import type { Activities } from '../activities';
import {
  BASE_MOVED,
  CHECKOUT_LOST,
  PublishOptions,
  PublishResult,
  RepoRef,
} from '../types';

export interface EntityRepoInput {
  /** An entity ref, looked up in the catalog, or a whole entity. */
  entity: string | Entity;
  /**
   * What the change is, for the branch name. A workflow that changes the same
   * repo more than once needs a different name for each.
   */
  name: string;
  /** Defaults to the repo's default branch. */
  baseBranch?: string;
  /** Defaults to a pull request. */
  publish?: Partial<PublishOptions>;
}

export interface EntityRepoSession {
  checkoutId: string;
  /** The checkout's folder. It only exists on the worker of `taskQueue`. */
  dir: string;
  baseSha: string;
  entity: Entity;
  entityRef: string;
  repo: RepoRef;
  /** Activities that use `dir` must run on this queue. */
  taskQueue: string;
}

export interface EntityRepoResult<T> {
  entityRef: string;
  repo: RepoRef;
  result: T;
  publish: PublishResult;
}

const MAX_CHECKOUTS = 3;

const shared = proxyActivities<Activities>({
  startToCloseTimeout: '1 minute',
  retry: { maximumAttempts: 5 },
});

/**
 * Options for activities that use a checkout. If the worker that has it is
 * gone, nothing picks them up, and `scheduleToStartTimeout` ends the wait.
 */
export function checkoutActivityOptions(taskQueue: string): ActivityOptions {
  return {
    taskQueue,
    scheduleToStartTimeout: '2 minutes',
    startToCloseTimeout: '30 minutes',
    heartbeatTimeout: '1 minute',
    // Don't delete a checkout while a cancelled activity still uses it.
    cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED,
    retry: { maximumAttempts: 3 },
  };
}

function needsFreshCheckout(e: unknown): boolean {
  if (!(e instanceof ActivityFailure)) return false;
  const { cause } = e;
  return (
    (cause instanceof TimeoutFailure &&
      cause.timeoutType === 'SCHEDULE_TO_START') ||
    (cause instanceof ApplicationFailure &&
      (cause.type === BASE_MOVED || cause.type === CHECKOUT_LOST))
  );
}

/**
 * Clone an entity's repo, let `fn` change it, publish the changes, and delete
 * the checkout however it ends.
 *
 * `fn` runs again from a fresh clone, up to three times in all, when the
 * worker with the checkout is lost or the base branch moved under a direct
 * push. So it must be fine to repeat.
 */
export async function withEntityRepo<T>(
  input: EntityRepoInput,
  fn: (session: EntityRepoSession) => Promise<T>,
): Promise<EntityRepoResult<T>> {
  const { entity, entityRef, repo } = await shared.resolveEntityRepo({
    entity: input.entity,
    baseBranch: input.baseBranch,
  });
  const publish: PublishOptions = { mode: 'pull-request', ...input.publish };
  // The same for every attempt, so a change is never published twice.
  const changeId = uuid4();

  for (let attempt = 1; ; attempt++) {
    const checkoutId = uuid4();
    const taskQueue = await shared.getWorkerTaskQueue();
    const local = proxyActivities<Activities>(
      checkoutActivityOptions(taskQueue),
    );
    try {
      const { dir, baseSha } = await local.checkoutRepo({ checkoutId, repo });
      const result = await fn({
        checkoutId,
        dir,
        baseSha,
        entity,
        entityRef,
        repo,
        taskQueue,
      });
      return {
        entityRef,
        repo,
        result,
        publish: await local.publishRepo({
          checkoutId,
          changeId,
          name: input.name,
          repo,
          baseSha,
          publish,
        }),
      };
    } catch (e) {
      if (attempt >= MAX_CHECKOUTS || !needsFreshCheckout(e)) throw e;
      log.warn('Starting again from a fresh checkout', { attempt });
    } finally {
      await CancellationScope.nonCancellable(async () => {
        try {
          await local.cleanupCheckout({ checkoutId });
        } catch (e) {
          // The worker is gone. A new one empties its work folder.
          log.warn('Could not delete the checkout', { checkoutId });
        }
      });
    }
  }
}

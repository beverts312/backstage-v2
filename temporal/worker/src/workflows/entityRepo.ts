import { proxyActivities } from '@temporalio/workflow';
import type { Activities } from '../activities';
import {
  EntityRepoInput,
  EntityRepoResult,
  checkoutActivityOptions,
  withEntityRepo,
} from './withEntityRepo';

export interface EntityRepoWorkflowInput extends Omit<EntityRepoInput, 'name'> {
  /** A key of `repoActions`. */
  action: string;
  params?: unknown;
}

const { validateRepoAction } = proxyActivities<Activities>({
  startToCloseTimeout: '1 minute',
  retry: { maximumAttempts: 5 },
});

/** Run one registered action in an entity's repo, and publish the changes. */
export async function entityRepoWorkflow(
  input: EntityRepoWorkflowInput,
): Promise<EntityRepoResult<string>> {
  const { action, params } = input;
  await validateRepoAction({ action, params });
  return withEntityRepo({ ...input, name: action }, session =>
    proxyActivities<Activities>(
      checkoutActivityOptions(session.taskQueue),
    ).runRepoAction({
      checkoutId: session.checkoutId,
      baseSha: session.baseSha,
      entity: session.entity,
      repo: session.repo,
      action,
      params,
    }),
  );
}

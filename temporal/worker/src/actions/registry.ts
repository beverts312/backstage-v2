import type { Entity } from '@backstage/catalog-model';
import type { ImportLogger } from '@beverts312/backstage-plugin-cloud-resources-import';
import { z } from 'zod';
import type { RepoRef } from '../types';
import { writeFilesAction } from './writeFiles';

export interface RepoActionContext {
  /** The checkout's root. Change files here; committing is done for you. */
  dir: string;
  entity: Entity;
  repo: RepoRef;
  logger: ImportLogger;
  /** Aborted when the workflow is cancelled. Pass it to anything slow. */
  signal: AbortSignal;
}

/** Something `entityRepoWorkflow` can do in an entity's repo. */
export interface RepoAction<T = any> {
  /** Checked before the repo is cloned. */
  params: z.ZodType<T>;
  /**
   * May run more than once, each time from a clean checkout. Returns a short
   * summary for the workflow's result.
   */
  run(ctx: RepoActionContext, params: T): Promise<string>;
}

/** Add an action here to make it available to `entityRepoWorkflow`. */
export const repoActions: Record<string, RepoAction> = {
  'write-files': writeFilesAction,
};

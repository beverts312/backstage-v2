import type { Entity } from '@backstage/catalog-model';

// Shared by workflows and activities. Workflow code is bundled for Temporal's
// sandbox, so nothing here may import Node modules or have side effects.

/** The queue workflows and activities that don't need a checkout run on. */
export const TASK_QUEUE = 'backstage';

/** Failure types that make `withEntityRepo` start again from a fresh clone. */
export const BASE_MOVED = 'BaseMoved';
export const CHECKOUT_LOST = 'CheckoutLost';

export interface RepoRef {
  owner: string;
  name: string;
  /** The branch that is cloned, and that changes go to. */
  baseBranch: string;
}

export interface ResolvedRepo {
  entity: Entity;
  entityRef: string;
  repo: RepoRef;
}

export interface CheckoutInfo {
  /** The checkout's folder, on the worker that made it. */
  dir: string;
  /** The commit that was cloned. */
  baseSha: string;
}

export interface PublishOptions {
  /**
   * - `pull-request`: push a branch and open a pull request, or update the
   *   one that is already open from it
   * - `push`: commit straight to the base branch
   * - `none`: publish nothing, and return what would change
   */
  mode: 'pull-request' | 'push' | 'none';
  /** The commit subject and pull request title. */
  title?: string;
  /** The commit body and pull request description. */
  body?: string;
}

export type PublishResult =
  | { status: 'nothing-to-do' }
  | { status: 'dry-run'; diffStat: string }
  | { status: 'pushed'; branch: string; commit: string }
  | {
      status: 'pull-request';
      branch: string;
      commit: string;
      number: number;
      url: string;
    };

export interface CloudImportInput {
  /** A file in the imports config folder, without `.yaml`. */
  config: string;
  /** Plan the import, but don't open or update a pull request. */
  dryRun?: boolean;
  /** Skip the config's `deletion.maxDeletePercent` check. */
  allowMassDelete?: boolean;
}

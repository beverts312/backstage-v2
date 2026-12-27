import { access, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Entity } from '@backstage/catalog-model';
import { ApplicationFailure } from '@temporalio/common';
import { RepoAction, repoActions } from '../actions/registry';
import { git } from '../lib/git';
import { CHECKOUT_LOST, CheckoutInfo, RepoRef } from '../types';
import { withHeartbeat } from './context';

export interface CheckoutDeps {
  workDir: string;
  githubToken: string;
  /** Where to clone from. Tests use a local repo. */
  remoteUrl?: (repo: RepoRef) => string;
  actions?: Record<string, RepoAction>;
}

const PREFIX = 'checkout-';

/** The folder of a checkout. Ids come from workflow input, so check them. */
export function checkoutDir(workDir: string, id: string): string {
  if (!/^[0-9a-f-]{36}$/.test(id)) {
    throw ApplicationFailure.nonRetryable(`Invalid checkout id: ${id}`);
  }
  return join(workDir, `${PREFIX}${id}`);
}

/** Fail in a way that makes the workflow clone again if a checkout is gone. */
export async function requireCheckout(dir: string): Promise<void> {
  try {
    await access(join(dir, '.git'));
  } catch {
    throw ApplicationFailure.nonRetryable(
      'The checkout is gone from this worker',
      CHECKOUT_LOST,
    );
  }
}

/** Delete checkouts that an earlier process left behind. */
export async function prepareWorkDir(workDir: string): Promise<void> {
  await mkdir(workDir, { recursive: true });
  for (const name of await readdir(workDir)) {
    if (name.startsWith(PREFIX)) {
      await rm(join(workDir, name), { recursive: true, force: true });
    }
  }
}

export function createCheckoutActivities(deps: CheckoutDeps) {
  const {
    workDir,
    githubToken: token,
    remoteUrl = repo => `https://github.com/${repo.owner}/${repo.name}.git`,
    actions = repoActions,
  } = deps;

  function parseAction(name: string, params: unknown) {
    if (!Object.hasOwn(actions, name)) {
      throw ApplicationFailure.nonRetryable(
        `Unknown action "${name}". Available: ${Object.keys(actions).join(
          ', ',
        )}`,
        'InvalidAction',
      );
    }
    const parsed = actions[name].params.safeParse(params ?? {});
    if (!parsed.success) {
      throw ApplicationFailure.nonRetryable(
        `Invalid params for "${name}": ${parsed.error.message}`,
        'InvalidAction',
      );
    }
    return { action: actions[name], params: parsed.data };
  }

  return {
    /** Fail early, before cloning, when an action can't run. */
    async validateRepoAction(input: { action: string; params?: unknown }) {
      parseAction(input.action, input.params);
    },

    async checkoutRepo(input: {
      checkoutId: string;
      repo: RepoRef;
    }): Promise<CheckoutInfo> {
      return withHeartbeat(async ({ signal }) => {
        const dir = checkoutDir(workDir, input.checkoutId);
        await rm(dir, { recursive: true, force: true });
        await mkdir(workDir, { recursive: true });
        await git(
          [
            'clone',
            '--quiet',
            '--depth=1',
            '--no-tags',
            `--branch=${input.repo.baseBranch}`,
            '--',
            remoteUrl(input.repo),
            dir,
          ],
          { cwd: workDir, token, signal },
        );
        return { dir, baseSha: await git(['rev-parse', 'HEAD'], { cwd: dir }) };
      });
    },

    async runRepoAction(input: {
      checkoutId: string;
      baseSha: string;
      entity: Entity;
      repo: RepoRef;
      action: string;
      params?: unknown;
    }): Promise<string> {
      const { action, params } = parseAction(input.action, input.params);
      return withHeartbeat(async ({ signal, logger }) => {
        const dir = checkoutDir(workDir, input.checkoutId);
        await requireCheckout(dir);
        // An earlier attempt may have failed halfway.
        await git(['reset', '--quiet', '--hard', input.baseSha], { cwd: dir });
        await git(['clean', '--quiet', '-ffdx'], { cwd: dir });
        const { entity, repo } = input;
        return action.run({ dir, entity, repo, signal, logger }, params);
      });
    },

    async cleanupCheckout(input: { checkoutId: string }): Promise<void> {
      await rm(checkoutDir(workDir, input.checkoutId), {
        recursive: true,
        force: true,
      });
    },
  };
}

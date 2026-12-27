import { createHash } from 'node:crypto';
import type { GithubClient } from '@beverts312/backstage-plugin-cloud-resources-import';
import { activityInfo } from '@temporalio/activity';
import { ApplicationFailure } from '@temporalio/common';
import { GitError, git } from '../lib/git';
import { upsertPullRequest } from '../lib/github';
import { BASE_MOVED, PublishOptions, PublishResult, RepoRef } from '../types';
import { checkoutDir, requireCheckout } from './checkout';
import { withHeartbeat } from './context';

export interface PublishDeps {
  workDir: string;
  githubToken: string;
  github: GithubClient;
  gitAuthor: { name: string; email: string };
}

const CHANGE_ID = 'Backstage-Change-Id';
const MAX_DIFF_STAT = 10_000;
/** How far back to look for a commit an earlier attempt pushed. */
const HISTORY = 50;

function slug(text: string): string {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  if (clean === text) return clean;
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 8);
  return clean ? `${clean}-${hash}` : hash;
}

/** The branch a workflow's pull request comes from. */
export function changeBranch(name: string, workflowId: string): string {
  return `backstage/${slug(name)}/${slug(workflowId)}`;
}

export function createPublishActivities(deps: PublishDeps) {
  const { workDir, githubToken: token, github, gitAuthor } = deps;

  return {
    /**
     * Commit what changed in a checkout as one commit, and push it or open a
     * pull request. Safe to repeat: the commit carries `changeId`, and one
     * that is already on GitHub isn't pushed again.
     */
    async publishRepo(input: {
      checkoutId: string;
      changeId: string;
      name: string;
      repo: RepoRef;
      baseSha: string;
      publish: PublishOptions;
    }): Promise<PublishResult> {
      return withHeartbeat(async ({ signal }) => {
        const { repo, baseSha, publish, changeId } = input;
        const { workflowId, runId } = activityInfo().workflowExecution!;
        const dir = checkoutDir(workDir, input.checkoutId);
        await requireCheckout(dir);

        const local = (...args: string[]) => git(args, { cwd: dir, signal });
        const remote = (...args: string[]) =>
          git(args, { cwd: dir, token, signal });

        const title = publish.title ?? `chore: ${input.name}`;
        const direct = publish.mode === 'push';
        const branch = direct
          ? repo.baseBranch
          : changeBranch(input.name, workflowId);

        const done = async (commit: string): Promise<PublishResult> => {
          if (direct) return { status: 'pushed', branch, commit };
          const pull = await upsertPullRequest(github, {
            repo,
            head: branch,
            title,
            body: [
              publish.body,
              `Opened by the Temporal workflow \`${workflowId}\`.`,
            ]
              .filter(Boolean)
              .join('\n\n'),
          });
          return { status: 'pull-request', branch, commit, ...pull };
        };

        if (publish.mode !== 'none') {
          const ref = `refs/heads/${branch}`;
          if (await remote('ls-remote', 'origin', ref)) {
            await remote(
              'fetch',
              '--quiet',
              '--no-tags',
              `--depth=${HISTORY}`,
              'origin',
              ref,
            );
            const pushed = await local(
              'log',
              `--max-count=1`,
              '--format=%H',
              '--fixed-strings',
              `--grep=${CHANGE_ID}: ${changeId}`,
              'FETCH_HEAD',
            );
            if (pushed) return done(pushed);
          }
        }

        // One commit on top of the base, even if the action committed too.
        await local('reset', '--quiet', '--soft', baseSha);
        await local('add', '--all');
        const diffStat = await local('diff', '--cached', '--stat', baseSha);
        if (!diffStat) return { status: 'nothing-to-do' };
        if (publish.mode === 'none') {
          return {
            status: 'dry-run',
            diffStat:
              diffStat.length > MAX_DIFF_STAT
                ? `${diffStat.slice(0, MAX_DIFF_STAT)}\n…`
                : diffStat,
          };
        }

        const message = [
          title,
          publish.body,
          `${CHANGE_ID}: ${changeId}\nTemporal-Run-Id: ${runId}`,
        ]
          .filter(Boolean)
          .join('\n\n');
        await local(
          '-c',
          `user.name=${gitAuthor.name}`,
          '-c',
          `user.email=${gitAuthor.email}`,
          'commit',
          '--quiet',
          '--cleanup=whitespace',
          `--message=${message}`,
        );
        const commit = await local('rev-parse', 'HEAD');

        // Only the workflow's own branch is ever overwritten.
        const refspec = `${direct ? '' : '+'}HEAD:refs/heads/${branch}`;
        try {
          await remote('push', '--quiet', 'origin', refspec);
        } catch (e) {
          if (e instanceof GitError) {
            if (e.stderr.includes('[remote rejected]')) {
              throw ApplicationFailure.nonRetryable(e.message, 'PushRejected');
            }
            if (direct && e.stderr.includes('[rejected]')) {
              throw ApplicationFailure.nonRetryable(
                `${branch} moved since it was cloned`,
                BASE_MOVED,
              );
            }
          }
          throw e;
        }
        return done(commit);
      });
    },
  };
}

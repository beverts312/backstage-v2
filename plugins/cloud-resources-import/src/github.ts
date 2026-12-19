import { ImportConfig } from './config';
import { formatPlanMarkdown, planTitle } from './markdown';
import { ImportPlan } from './plan';
import { RepoFile } from './repo';
import { ImportLogger } from './types';

/**
 * The part of an Octokit client the importer uses: `request`. Any Octokit
 * works (`@octokit/rest`, `@octokit/core`, or the one Backstage's GitHub
 * integration gives you). It must throw on error statuses, with `status` set.
 *
 * @public
 */
export interface GithubClient {
  request(
    route: string,
    params?: Record<string, unknown>,
  ): Promise<{ data: any }>;
}

/**
 * Where the entity repo is: the config's `repo`.
 *
 * @public
 */
export type GithubRepo = ImportConfig['repo'];

const isNotFound = (e: unknown) =>
  typeof e === 'object' &&
  e !== null &&
  (e as { status?: number }).status === 404;

const BLOB_CONCURRENCY = 8;

/**
 * The branch a config's import PR comes from.
 *
 * @public
 */
export function importBranchName(configName: string): string {
  return `cloud-import/${configName}`;
}

/**
 * The repo's files and the commit they were read at.
 *
 * @public
 */
export interface GithubRepoFiles {
  files: RepoFile[];
  /** The base branch's commit. Pass it to `publishPlan` as `baseSha`. */
  sha: string;
}

/**
 * Read the YAML files under `repo.path` on the base branch through the
 * GitHub API, without a checkout.
 *
 * @public
 */
export async function readGithubRepoFiles(options: {
  client: GithubClient;
  repo: GithubRepo;
}): Promise<GithubRepoFiles> {
  const { client, repo } = options;
  const coords = { owner: repo.owner, repo: repo.name };
  const { data: ref } = await client.request(
    'GET /repos/{owner}/{repo}/git/ref/{ref}',
    { ...coords, ref: `heads/${repo.branch}` },
  );
  const sha: string = ref.object.sha;
  const { data: commit } = await client.request(
    'GET /repos/{owner}/{repo}/git/commits/{commit_sha}',
    { ...coords, commit_sha: sha },
  );
  const { data: tree } = await client.request(
    'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
    { ...coords, tree_sha: commit.tree.sha, recursive: '1' },
  );
  if (tree.truncated) {
    throw new Error(
      `${repo.owner}/${repo.name} is too big to read through the GitHub API. Run the import against a local checkout instead.`,
    );
  }

  const prefix = repo.path ? `${repo.path}/` : '';
  const wanted = (tree.tree as { path: string; type: string; sha: string }[])
    .filter(
      entry =>
        entry.type === 'blob' &&
        entry.path.startsWith(prefix) &&
        /\.ya?ml$/i.test(entry.path),
    )
    .sort((a, b) => (a.path < b.path ? -1 : Number(a.path > b.path)));

  const files: RepoFile[] = new Array(wanted.length);
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const i = next++;
      const { data: blob } = await client.request(
        'GET /repos/{owner}/{repo}/git/blobs/{file_sha}',
        { ...coords, file_sha: wanted[i].sha },
      );
      files[i] = {
        path: wanted[i].path,
        content: Buffer.from(blob.content, blob.encoding ?? 'base64').toString(
          'utf8',
        ),
      };
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(BLOB_CONCURRENCY, wanted.length) }, worker),
  );
  return { files, sha };
}

/**
 * What {@link publishPlan} did.
 *
 * @public
 */
export type PublishResult =
  | { status: 'created' | 'updated'; number: number; url: string }
  /** The open PR already has these changes. */
  | { status: 'unchanged'; number: number; url: string }
  /** The plan was empty, and the open PR was closed. */
  | { status: 'closed'; number: number; url: string }
  /** The plan was empty, and there was no PR. */
  | { status: 'nothing-to-do' };

/**
 * Options for {@link publishPlan}.
 *
 * @public
 */
export interface PublishPlanOptions {
  client: GithubClient;
  config: Pick<ImportConfig, 'name' | 'repo'>;
  plan: ImportPlan;
  /**
   * The base branch commit the plan was made against, from
   * `readGithubRepoFiles`. Defaults to the branch's current commit.
   */
  baseSha?: string;
  logger?: ImportLogger;
}

/**
 * Put a plan in the config's import pull request.
 *
 * The branch `cloud-import/<name>` is reset to one commit on top of the base
 * branch each run, made with the Git Data API (no `git` needed). The open PR
 * from that branch is updated, or a new one is opened. An empty plan closes
 * the open PR and deletes the branch.
 *
 * @public
 */
export async function publishPlan(
  options: PublishPlanOptions,
): Promise<PublishResult> {
  const { client, config, plan, logger } = options;
  const { repo } = config;
  const coords = { owner: repo.owner, repo: repo.name };
  const branch = importBranchName(config.name);

  const { data: pulls } = await client.request(
    'GET /repos/{owner}/{repo}/pulls',
    {
      ...coords,
      state: 'open',
      head: `${repo.owner}:${branch}`,
      base: repo.branch,
      per_page: 1,
    },
  );
  const open = pulls[0] as { number: number; html_url: string } | undefined;

  const branchHead = async (): Promise<string | undefined> => {
    try {
      const { data } = await client.request(
        'GET /repos/{owner}/{repo}/git/ref/{ref}',
        { ...coords, ref: `heads/${branch}` },
      );
      return data.object.sha;
    } catch (e) {
      if (isNotFound(e)) return undefined;
      throw e;
    }
  };

  if (plan.changes.length === 0) {
    if (open) {
      await client.request(
        'POST /repos/{owner}/{repo}/issues/{issue_number}/comments',
        {
          ...coords,
          issue_number: open.number,
          body: 'The latest import found nothing to change, so this pull request is closed.',
        },
      );
      await client.request('PATCH /repos/{owner}/{repo}/pulls/{pull_number}', {
        ...coords,
        pull_number: open.number,
        state: 'closed',
      });
    }
    if (await branchHead()) {
      await client.request('DELETE /repos/{owner}/{repo}/git/refs/{ref}', {
        ...coords,
        ref: `heads/${branch}`,
      });
    }
    if (open) {
      logger?.info(`Nothing to change; closed ${open.html_url}`);
      return { status: 'closed', number: open.number, url: open.html_url };
    }
    logger?.info('Nothing to change.');
    return { status: 'nothing-to-do' };
  }

  let baseSha = options.baseSha;
  if (!baseSha) {
    const { data } = await client.request(
      'GET /repos/{owner}/{repo}/git/ref/{ref}',
      { ...coords, ref: `heads/${repo.branch}` },
    );
    baseSha = data.object.sha as string;
  }
  const { data: baseCommit } = await client.request(
    'GET /repos/{owner}/{repo}/git/commits/{commit_sha}',
    { ...coords, commit_sha: baseSha },
  );

  const { data: tree } = await client.request(
    'POST /repos/{owner}/{repo}/git/trees',
    {
      ...coords,
      base_tree: baseCommit.tree.sha,
      tree: plan.changes.map(change =>
        change.action === 'delete'
          ? { path: change.path, mode: '100644', type: 'blob', sha: null }
          : {
              path: change.path,
              mode: '100644',
              type: 'blob',
              content: change.content,
            },
      ),
    },
  );

  const title = planTitle(plan);
  const body = formatPlanMarkdown(plan);
  const current = await branchHead();

  // Leave the branch alone when it already holds exactly this change, so
  // reviews and CI aren't restarted for nothing.
  let same = false;
  if (current && open) {
    const { data: head } = await client.request(
      'GET /repos/{owner}/{repo}/git/commits/{commit_sha}',
      { ...coords, commit_sha: current },
    );
    same =
      head.tree.sha === tree.sha &&
      head.parents.length === 1 &&
      head.parents[0].sha === baseSha;
  }

  if (!same) {
    const { data: commit } = await client.request(
      'POST /repos/{owner}/{repo}/git/commits',
      {
        ...coords,
        message: `${title}\n\nGenerated by the cloud resources importer.`,
        tree: tree.sha,
        parents: [baseSha],
      },
    );
    if (current) {
      await client.request('PATCH /repos/{owner}/{repo}/git/refs/{ref}', {
        ...coords,
        ref: `heads/${branch}`,
        sha: commit.sha,
        force: true,
      });
    } else {
      await client.request('POST /repos/{owner}/{repo}/git/refs', {
        ...coords,
        ref: `refs/heads/${branch}`,
        sha: commit.sha,
      });
    }
  }

  if (open) {
    await client.request('PATCH /repos/{owner}/{repo}/pulls/{pull_number}', {
      ...coords,
      pull_number: open.number,
      title,
      body,
    });
    const status = same ? 'unchanged' : 'updated';
    logger?.info(
      `${status === 'updated' ? 'Updated' : 'No change to'} ${open.html_url}`,
    );
    return { status, number: open.number, url: open.html_url };
  }

  const { data: created } = await client.request(
    'POST /repos/{owner}/{repo}/pulls',
    { ...coords, title, body, head: branch, base: repo.branch },
  );
  logger?.info(`Opened ${created.html_url}`);
  return { status: 'created', number: created.number, url: created.html_url };
}

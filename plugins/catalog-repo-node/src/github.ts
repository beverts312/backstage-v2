import { ConflictError, InputError } from '@backstage/errors';
import {
  ClosePullRequestOptions,
  ClosePullRequestResult,
  CommitToBaseBranchOptions,
  CommitToBaseBranchResult,
  FileChange,
  GithubClient,
  GithubRepo,
  GithubRepoFiles,
  OpenPullRequest,
  PublishPullRequestOptions,
  PublishPullRequestResult,
  RepoFile,
} from './types';

type Repo = Omit<GithubRepo, 'path'>;

const BLOB_CONCURRENCY = 8;
const PAGE_SIZE = 100;

const isYaml = (path: string) => /\.ya?ml$/i.test(path);

const isNotFound = (e: unknown) =>
  typeof e === 'object' &&
  e !== null &&
  (e as { status?: number }).status === 404;

const coordsOf = (repo: Repo) => ({ owner: repo.owner, repo: repo.name });

/**
 * The commit a branch is at. Throws if there is no such branch.
 *
 * @public
 */
export async function getBranchSha(options: {
  client: GithubClient;
  repo: Repo;
  /** Defaults to the repo's base branch. */
  branch?: string;
}): Promise<string> {
  const { client, repo, branch = repo.branch } = options;
  const { data } = await client.request(
    'GET /repos/{owner}/{repo}/git/ref/{ref}',
    { ...coordsOf(repo), ref: `heads/${branch}` },
  );
  return data.object.sha;
}

async function findBranchSha(
  client: GithubClient,
  repo: Repo,
  branch: string,
): Promise<string | undefined> {
  try {
    return await getBranchSha({ client, repo, branch });
  } catch (e) {
    if (isNotFound(e)) return undefined;
    throw e;
  }
}

async function findOpenPullRequest(
  client: GithubClient,
  repo: Repo,
  branch: string,
): Promise<{ number: number; html_url: string } | undefined> {
  const { data } = await client.request('GET /repos/{owner}/{repo}/pulls', {
    ...coordsOf(repo),
    state: 'open',
    head: `${repo.owner}:${branch}`,
    base: repo.branch,
    per_page: 1,
  });
  return data[0];
}

/** The content of files, by the SHA of their blobs, in the same order. */
async function readBlobs(
  client: GithubClient,
  repo: Repo,
  wanted: { path: string; sha: string }[],
): Promise<RepoFile[]> {
  const files: RepoFile[] = new Array(wanted.length);
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const i = next++;
      const { data: blob } = await client.request(
        'GET /repos/{owner}/{repo}/git/blobs/{file_sha}',
        { ...coordsOf(repo), file_sha: wanted[i].sha },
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
  return files;
}

async function readAllPages(
  client: GithubClient,
  route: string,
  params: Record<string, unknown>,
): Promise<any[]> {
  const items: any[] = [];
  for (let page = 1; ; page++) {
    const { data } = await client.request(route, {
      ...params,
      per_page: PAGE_SIZE,
      page,
    });
    items.push(...data);
    if (data.length < PAGE_SIZE) return items;
  }
}

/**
 * The open pull requests to the base branch from branches whose name starts
 * with `branchPrefix`, with the YAML files they add or change. Those from
 * forks are left out, as anyone can open one.
 *
 * @public
 */
export async function listOpenPullRequests(options: {
  client: GithubClient;
  repo: Repo;
  branchPrefix: string;
}): Promise<OpenPullRequest[]> {
  const { client, repo, branchPrefix } = options;
  const coords = coordsOf(repo);
  const open = await readAllPages(client, 'GET /repos/{owner}/{repo}/pulls', {
    ...coords,
    state: 'open',
    base: repo.branch,
  });
  const result: OpenPullRequest[] = [];
  for (const pr of open) {
    // `head.repo` is null when a fork was deleted.
    if (
      pr.head.repo?.id === pr.base.repo.id &&
      pr.head.ref.startsWith(branchPrefix)
    ) {
      const changed = await readAllPages(
        client,
        'GET /repos/{owner}/{repo}/pulls/{pull_number}/files',
        { ...coords, pull_number: pr.number },
      );
      const wanted = changed
        .filter(
          ({ filename, status }) => status !== 'removed' && isYaml(filename),
        )
        .map(({ filename, sha }) => ({ path: filename, sha }));
      result.push({
        number: pr.number,
        url: pr.html_url,
        branch: pr.head.ref,
        files: await readBlobs(client, repo, wanted),
      });
    }
  }
  return result;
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
  const coords = coordsOf(repo);
  const sha = await getBranchSha({ client, repo });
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
      `${repo.owner}/${repo.name} is too big to read through the GitHub API. Use a local checkout instead.`,
    );
  }

  const prefix = repo.path ? `${repo.path}/` : '';
  const wanted = (tree.tree as { path: string; type: string; sha: string }[])
    .filter(
      entry =>
        entry.type === 'blob' &&
        entry.path.startsWith(prefix) &&
        isYaml(entry.path),
    )
    .sort((a, b) => (a.path < b.path ? -1 : Number(a.path > b.path)));

  return { files: await readBlobs(client, repo, wanted), sha };
}

/**
 * Reads one file as it is in a commit. Undefined if there is none.
 *
 * @public
 */
export async function readGithubRepoFile(options: {
  client: GithubClient;
  repo: Pick<GithubRepo, 'owner' | 'name'>;
  path: string;
  /** Of the commit, such as from `getBranchSha`. */
  sha: string;
}): Promise<string | undefined> {
  const { client, repo, path, sha } = options;
  try {
    const { data } = await client.request(
      'GET /repos/{owner}/{repo}/contents/{path}',
      { owner: repo.owner, repo: repo.name, path, ref: sha },
    );
    return typeof data.content === 'string'
      ? Buffer.from(data.content, 'base64').toString('utf8')
      : undefined;
  } catch (e) {
    if ((e as { status?: number }).status === 404) return undefined;
    throw e;
  }
}

/** Makes the tree of a commit with changes on top. Returns its SHA. */
async function createTree(
  client: GithubClient,
  repo: Repo,
  baseSha: string,
  changes: FileChange[],
): Promise<string> {
  const coords = coordsOf(repo);
  const { data: baseCommit } = await client.request(
    'GET /repos/{owner}/{repo}/git/commits/{commit_sha}',
    { ...coords, commit_sha: baseSha },
  );
  const { data: tree } = await client.request(
    'POST /repos/{owner}/{repo}/git/trees',
    {
      ...coords,
      base_tree: baseCommit.tree.sha,
      tree: changes.map(({ path, content }) => ({
        path,
        mode: '100644',
        type: 'blob',
        ...(content === null ? { sha: null } : { content }),
      })),
    },
  );
  return tree.sha;
}

/**
 * Put changes in a pull request.
 *
 * The branch is reset to one commit on top of `baseSha`, made with the Git
 * Data API (no `git` needed). The open pull request from that branch is
 * updated, or a new one is opened. This never writes to the base branch.
 *
 * @public
 */
export async function publishPullRequest(
  options: PublishPullRequestOptions,
): Promise<PublishPullRequestResult> {
  const { client, repo, branch, changes, baseSha, title, body, logger } =
    options;
  if (changes.length === 0) {
    throw new InputError('A pull request needs at least one change');
  }
  if (branch === repo.branch) {
    throw new InputError(
      `The pull request can't come from its own base branch, '${branch}'`,
    );
  }
  const coords = coordsOf(repo);
  const open = await findOpenPullRequest(client, repo, branch);

  const treeSha = await createTree(client, repo, baseSha, changes);

  const current = await findBranchSha(client, repo, branch);

  // Leave the branch alone when it already holds exactly this change, so
  // reviews and CI aren't restarted for nothing.
  let same = false;
  if (current && open) {
    const { data: head } = await client.request(
      'GET /repos/{owner}/{repo}/git/commits/{commit_sha}',
      { ...coords, commit_sha: current },
    );
    same =
      head.tree.sha === treeSha &&
      head.parents.length === 1 &&
      head.parents[0].sha === baseSha;
  }

  if (!same) {
    const { data: commit } = await client.request(
      'POST /repos/{owner}/{repo}/git/commits',
      {
        ...coords,
        message: options.commitMessage ?? title,
        tree: treeSha,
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
    logger?.info(`${same ? 'No change to' : 'Updated'} ${open.html_url}`);
    return {
      status: same ? 'unchanged' : 'updated',
      number: open.number,
      url: open.html_url,
    };
  }

  const { data: created } = await client.request(
    'POST /repos/{owner}/{repo}/pulls',
    { ...coords, title, body, head: branch, base: repo.branch },
  );
  logger?.info(`Opened ${created.html_url}`);
  return { status: 'created', number: created.number, url: created.html_url };
}

/**
 * Put changes on the base branch in one commit, without a pull request.
 *
 * Never forced. Throws a `ConflictError`, and changes nothing, when the branch
 * has moved on from `baseSha`, or its rules don't allow it.
 *
 * @public
 */
export async function commitToBaseBranch(
  options: CommitToBaseBranchOptions,
): Promise<CommitToBaseBranchResult> {
  const { client, repo, changes, baseSha, message, logger } = options;
  if (changes.length === 0) {
    throw new InputError('A commit needs at least one change');
  }
  const coords = coordsOf(repo);
  const { data: commit } = await client.request(
    'POST /repos/{owner}/{repo}/git/commits',
    {
      ...coords,
      message,
      tree: await createTree(client, repo, baseSha, changes),
      parents: [baseSha],
    },
  );
  try {
    await client.request('PATCH /repos/{owner}/{repo}/git/refs/{ref}', {
      ...coords,
      ref: `heads/${repo.branch}`,
      sha: commit.sha,
      force: false,
    });
  } catch (e) {
    // GitHub answers both with the same status.
    if ((e as { status?: number }).status !== 422) throw e;
    if ((await getBranchSha({ client, repo })) !== baseSha) {
      throw new ConflictError(
        `The branch '${repo.branch}' has just changed. Try again`,
      );
    }
    throw new ConflictError(
      `The branch '${repo.branch}' does not accept direct commits: ${
        (e as Error).message
      }`,
    );
  }
  logger?.info(`Committed ${commit.html_url}`);
  return { sha: commit.sha, url: commit.html_url };
}

/**
 * Close the open pull request from a branch, if there is one, and delete the
 * branch.
 *
 * @public
 */
export async function closePullRequest(
  options: ClosePullRequestOptions,
): Promise<ClosePullRequestResult> {
  const { client, repo, branch, comment, logger } = options;
  if (branch === repo.branch) {
    throw new InputError(`'${branch}' is the base branch`);
  }
  const coords = coordsOf(repo);
  const open = await findOpenPullRequest(client, repo, branch);
  if (open) {
    if (comment) {
      await client.request(
        'POST /repos/{owner}/{repo}/issues/{issue_number}/comments',
        { ...coords, issue_number: open.number, body: comment },
      );
    }
    await client.request('PATCH /repos/{owner}/{repo}/pulls/{pull_number}', {
      ...coords,
      pull_number: open.number,
      state: 'closed',
    });
  }
  if (await findBranchSha(client, repo, branch)) {
    await client.request('DELETE /repos/{owner}/{repo}/git/refs/{ref}', {
      ...coords,
      ref: `heads/${branch}`,
    });
  }
  if (!open) {
    return { status: 'nothing-to-do' };
  }
  logger?.info(`Closed ${open.html_url}`);
  return { status: 'closed', number: open.number, url: open.html_url };
}

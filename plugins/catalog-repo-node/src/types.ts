/**
 * The part of an Octokit client this library uses: `request`. Any Octokit
 * works, such as the one from `createGithubClient`. It must throw on error
 * statuses, with `status` set.
 *
 * @public
 */
export interface GithubClient {
  request(
    route: string,
    params?: Record<string, unknown>,
  ): Promise<{ data: any }>;
}

/** Where the entity files are. @public */
export interface GithubRepo {
  owner: string;
  name: string;
  /** The base branch: files are read from it, and pull requests target it. */
  branch: string;
  /** The folder the files live under. Empty for the whole repo. */
  path: string;
}

/**
 * A file in the repo. Paths are relative to the repo root and use `/`.
 *
 * @public
 */
export interface RepoFile {
  path: string;
  content: string;
}

/** The repo's files and the commit they were read at. @public */
export interface GithubRepoFiles {
  files: RepoFile[];
  /** The base branch's commit. Pass it to `publishPullRequest` as `baseSha`. */
  sha: string;
}

/** An open pull request, from `listOpenPullRequests`. @public */
export interface OpenPullRequest {
  number: number;
  url: string;
  /** The branch it comes from. */
  branch: string;
  /** The YAML files it adds or changes, as they are on its branch. */
  files: RepoFile[];
}

/**
 * A file to write, or to delete if `content` is `null`.
 *
 * @public
 */
export interface FileChange {
  path: string;
  content: string | null;
}

/** Where progress is reported. Backstage's `LoggerService` works. @public */
export interface CatalogRepoLogger {
  info(message: string): void;
}

/** Options for `publishPullRequest`. @public */
export interface PublishPullRequestOptions {
  client: GithubClient;
  repo: Omit<GithubRepo, 'path'>;
  /**
   * The branch the pull request comes from. It is reset, so use one that
   * only this kind of change writes to.
   */
  branch: string;
  /** At least one. */
  changes: FileChange[];
  /**
   * The base branch commit the changes were made from, from
   * `readGithubRepoFiles`. The new commit goes on top of this one, so
   * anything merged since then is kept: GitHub merges the two, or shows a
   * conflict.
   */
  baseSha: string;
  title: string;
  body: string;
  /** Defaults to the title. */
  commitMessage?: string;
  logger?: CatalogRepoLogger;
}

/** What `publishPullRequest` did. @public */
export interface PublishPullRequestResult {
  /** `unchanged`: the open pull request already has these changes. */
  status: 'created' | 'updated' | 'unchanged';
  number: number;
  url: string;
}

/** Options for `commitToBaseBranch`. @public */
export interface CommitToBaseBranchOptions {
  client: GithubClient;
  repo: Omit<GithubRepo, 'path'>;
  /** At least one. */
  changes: FileChange[];
  /**
   * The base branch commit the changes were made from, from
   * `readGithubRepoFiles`. Nothing is changed if the branch has moved on.
   */
  baseSha: string;
  message: string;
  logger?: CatalogRepoLogger;
}

/** The commit that `commitToBaseBranch` made. @public */
export interface CommitToBaseBranchResult {
  sha: string;
  url: string;
}

/** Options for `closePullRequest`. @public */
export interface ClosePullRequestOptions {
  client: GithubClient;
  repo: Omit<GithubRepo, 'path'>;
  /** The branch the pull request comes from. It is deleted. */
  branch: string;
  /** Says why, on the pull request. */
  comment?: string;
  logger?: CatalogRepoLogger;
}

/** What `closePullRequest` did. @public */
export type ClosePullRequestResult =
  | { status: 'closed'; number: number; url: string }
  /** There was no open pull request. */
  | { status: 'nothing-to-do' };

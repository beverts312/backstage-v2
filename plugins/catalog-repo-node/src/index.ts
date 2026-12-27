/**
 * Node library to change the entity YAML in a catalog repo by pull request.
 *
 * @packageDocumentation
 */
export { createGithubClient } from './client';
export { setEntityAnnotations } from './annotations';
export {
  closePullRequest,
  getBranchSha,
  publishPullRequest,
  readGithubRepoFiles,
} from './github';
export type {
  CatalogRepoLogger,
  ClosePullRequestOptions,
  ClosePullRequestResult,
  FileChange,
  GithubClient,
  GithubRepo,
  GithubRepoFiles,
  PublishPullRequestOptions,
  PublishPullRequestResult,
  RepoFile,
} from './types';

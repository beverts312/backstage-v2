/**
 * Node library to change the entity YAML in a catalog repo, by pull request or directly.
 *
 * @packageDocumentation
 */
export { createBlobCache } from './blobCache';
export { createGithubClient } from './client';
export { setEntityAnnotations } from './annotations';
export {
  entityToYaml,
  getEntityFromYaml,
  removeEntityFromYaml,
  updateEntityInYaml,
} from './entities';
export {
  closePullRequest,
  commitToBaseBranch,
  getBranchSha,
  listOpenPullRequests,
  publishPullRequest,
  readGithubRepoFiles,
} from './github';
export type {
  CatalogRepoLogger,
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

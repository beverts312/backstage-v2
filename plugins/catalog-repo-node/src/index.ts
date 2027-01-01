/**
 * Node library to change the entity YAML in a catalog repo, by pull request or directly.
 *
 * @packageDocumentation
 */
export { createBlobCache } from './blobCache';
export { createGithubClient } from './client';
export { readGithubRepoConfig } from './config';
export type { ConfiguredGithubRepo } from './config';
export { setEntityAnnotations } from './annotations';
export {
  entityToYaml,
  getEntityFromYaml,
  getEntityRefsFromYaml,
  removeEntityFromYaml,
  updateEntityInYaml,
} from './entities';
export {
  closePullRequest,
  commitToBaseBranch,
  getBranchSha,
  listOpenPullRequests,
  publishPullRequest,
  readGithubRepoFile,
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

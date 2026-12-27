import { LoggerService } from '@backstage/backend-plugin-api';
import {
  ConflictError,
  NotImplementedError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import {
  commitToBaseBranch,
  createGithubClient,
  FileChange,
  GithubClient,
  GithubRepoFiles,
  listOpenPullRequests,
  OpenPullRequest,
  publishPullRequest,
  readGithubRepoFiles,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  UBIQUITI_BRANCH_PREFIX,
  UbiquitiCatalogRepo,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { CatalogRepoReader } from './CatalogRepoReader';

const BLOB_ROUTE = 'GET /repos/{owner}/{repo}/git/blobs/{file_sha}';
const MAX_BLOBS = 5000;

/** The catalog repo as it is now, to base a change on. */
export interface CatalogRepoSnapshot {
  client: GithubClient;
  base: GithubRepoFiles;
  /** Those of this plugin. */
  pullRequests: OpenPullRequest[];
}

export interface PullRequestResult {
  status: 'created' | 'already-open';
  pullRequestUrl: string;
}

/** Changes the catalog repo, by pull request or directly. Does not check permissions. */
export class CatalogRepoEditor {
  /** Files by SHA, which never change. Reading a whole repo takes many calls. */
  private readonly blobs = new Map<string, Promise<{ data: any }>>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly options: {
      catalogRepo: CatalogRepoReader;
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      repo?: UbiquitiCatalogRepo;
    },
  ) {}

  /** Throws if there is no catalog repo to change. */
  get repo(): UbiquitiCatalogRepo {
    if (!this.options.repo) {
      throw new NotImplementedError(
        'The catalog can only be changed when ubiquiti.catalogRepo is configured',
      );
    }
    return this.options.repo;
  }

  /**
   * Does one thing at a time, so that two changes can't both find that nothing
   * is in the way.
   */
  inTurn<T>(action: () => Promise<T>): Promise<T> {
    const result = this.queue.then(action);
    this.queue = result.catch(() => {});
    return result;
  }

  read(): Promise<CatalogRepoSnapshot> {
    const { repo } = this;
    return this.github('read the catalog repo', async () => {
      const { integrations } = this.options;
      const client = this.withBlobCache(
        await createGithubClient({ integrations, repoUrl: repo.url }),
      );
      const [base, pullRequests] = await Promise.all([
        readGithubRepoFiles({ client, repo: { ...repo, path: '' } }),
        listOpenPullRequests({
          client,
          repo,
          branchPrefix: UBIQUITI_BRANCH_PREFIX,
        }),
      ]);
      return { client, base, pullRequests };
    });
  }

  async publish(
    snapshot: CatalogRepoSnapshot,
    options: {
      branch: string;
      changes: FileChange[];
      title: string;
      body: string;
    },
  ): Promise<PullRequestResult> {
    const { repo } = this;
    const { status, url } = await this.github('open a pull request', () =>
      publishPullRequest({
        client: snapshot.client,
        repo,
        baseSha: snapshot.base.sha,
        logger: this.options.logger,
        ...options,
      }),
    );
    this.options.catalogRepo.forget();
    return {
      status: status === 'created' ? 'created' : 'already-open',
      pullRequestUrl: url,
    };
  }

  /** Changes the base branch, without a pull request. */
  async commit(
    snapshot: CatalogRepoSnapshot,
    options: { changes: FileChange[]; title: string; body: string },
  ): Promise<{ commitUrl: string }> {
    const { changes, title, body } = options;
    const { url } = await this.github('commit to the catalog repo', () =>
      commitToBaseBranch({
        client: snapshot.client,
        repo: this.repo,
        baseSha: snapshot.base.sha,
        changes,
        message: `${title}\n\n${body}`,
        logger: this.options.logger,
      }),
    );
    this.options.catalogRepo.forget();
    return { commitUrl: url };
  }

  /**
   * The log says why GitHub failed, and the caller only that it did. Unless it
   * is a conflict, which the caller can do something about.
   */
  private async github<T>(what: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      this.options.logger.error(
        `Could not ${what} on ${this.repo.url}: ${(error as Error).message}`,
      );
      if (error instanceof ConflictError) {
        throw error;
      }
      throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
    }
  }

  private withBlobCache(client: GithubClient): GithubClient {
    return {
      request: (route, params) => {
        if (route !== BLOB_ROUTE) {
          return client.request(route, params);
        }
        const key = String(params?.file_sha);
        let blob = this.blobs.get(key);
        if (!blob) {
          if (this.blobs.size >= MAX_BLOBS) {
            this.blobs.clear();
          }
          blob = client.request(route, params);
          this.blobs.set(key, blob);
          blob.catch(() => this.blobs.delete(key));
        }
        return blob;
      },
    };
  }
}

/** In code, so that nothing a user typed is a link or mentions someone. */
export const code = (text: string) =>
  `\`${text.replace(/[`\s]+/g, ' ').trim()}\``;

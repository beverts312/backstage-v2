import { LoggerService } from '@backstage/backend-plugin-api';
import { ScmIntegrationRegistry } from '@backstage/integration';
import {
  commitToBaseBranch,
  createBlobCache,
  createGithubClient,
  readGithubRepoFiles,
  RepoFile,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { CatalogRefresher } from '../CatalogRefresher';
import { PeopleRepo } from '../config';
import { guard } from './guard';
import { PeopleStore, Snapshot } from './types';

/** People in a GitHub repo, with a commit for each change. */
export class GithubPeopleStore implements PeopleStore {
  private readonly withBlobCache = createBlobCache();

  constructor(
    private readonly options: {
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      refresher: CatalogRefresher;
      repo: PeopleRepo;
    },
  ) {}

  get folder() {
    return this.options.repo.path;
  }

  urlOf(path: string) {
    const { url, branch } = this.options.repo;
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    return `${url}/blob/${encodeURI(branch)}/${encoded}`;
  }

  read(): Promise<Snapshot> {
    const { integrations, logger, refresher, repo } = this.options;
    return guard(logger, 'read the catalog repo', repo.url, async () => {
      const client = this.withBlobCache(
        await createGithubClient({ integrations, repoUrl: repo.url }),
      );
      const { files, sha } = await readGithubRepoFiles({ client, repo });
      const isDirect = ({ path }: RepoFile) =>
        !path.slice(repo.path.length + 1).includes('/');
      return {
        files: files.filter(isDirect),
        write: async ({ changes, title, user }) => {
          const { url } = await guard(
            logger,
            'commit to the catalog repo',
            repo.url,
            () =>
              commitToBaseBranch({
                client,
                repo,
                baseSha: sha,
                changes,
                // Never what changed, as that is personal.
                message: `${title}\n\nBy ${user} in Backstage.`,
                logger,
              }),
          );
          await refresher.refresh(repo);
          return { commitUrl: url };
        },
      };
    });
  }
}

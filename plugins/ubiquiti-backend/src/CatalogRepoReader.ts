import { LoggerService } from '@backstage/backend-plugin-api';
import { ScmIntegrationRegistry } from '@backstage/integration';
import {
  createGithubClient,
  listOpenPullRequests,
  OpenPullRequest,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import {
  readUbiquitiAssociations,
  UBIQUITI_BRANCH_PREFIX,
  UbiquitiAssociations,
  UbiquitiCatalogRepo,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { parseAllDocuments } from 'yaml';

/** GitHub limits how often it can be asked, and pages refresh by themselves. */
const CACHE_MS = 30_000;

/** What the catalog repo has. What is undefined could not be read. */
export interface CatalogRepoState {
  associations?: UbiquitiAssociations;
  /** The link of the open pull request that adds each MAC address. */
  pullRequests?: Map<string, string>;
}

/** Reads the associations files and the plugin's open pull requests. */
export class CatalogRepoReader {
  private cached?: { state: Promise<CatalogRepoState>; expires: number };

  constructor(
    private readonly options: {
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      /** Without one, there are no associations files or pull requests. */
      repo?: UbiquitiCatalogRepo;
      cacheMs?: number;
    },
  ) {}

  /** Never throws. Failures are logged, and kept as long as answers are. */
  read(): Promise<CatalogRepoState> {
    const { repo, cacheMs = CACHE_MS } = this.options;
    if (!repo) {
      return Promise.resolve({
        associations: { forSite: () => [] },
        pullRequests: new Map(),
      });
    }
    if (!this.cached || this.cached.expires <= Date.now()) {
      this.cached = {
        state: this.load(repo),
        expires: Date.now() + cacheMs,
      };
    }
    return this.cached.state;
  }

  private async load(repo: UbiquitiCatalogRepo): Promise<CatalogRepoState> {
    const { integrations, logger } = this.options;
    const attempt = async <T>(what: string, request: Promise<T>) => {
      try {
        return await request;
      } catch (error) {
        logger.warn(
          `Could not read the ${what} in ${repo.url}: ${
            (error as Error).message
          }`,
        );
        return undefined;
      }
    };
    const [associations, pullRequests] = await Promise.all([
      attempt(
        'associations files',
        readUbiquitiAssociations({ integrations, repo }),
      ),
      attempt(
        'open pull requests',
        createGithubClient({ integrations, repoUrl: repo.url }).then(client =>
          listOpenPullRequests({
            client,
            repo,
            branchPrefix: UBIQUITI_BRANCH_PREFIX,
          }),
        ),
      ),
    ]);
    return {
      associations,
      pullRequests: pullRequests && byMacAddress(pullRequests),
    };
  }
}

function byMacAddress(pullRequests: OpenPullRequest[]): Map<string, string> {
  const links = new Map<string, string>();
  for (const { url, files } of pullRequests) {
    for (const macAddress of files.flatMap(file =>
      macAddressesIn(file.content),
    )) {
      if (!links.has(macAddress)) {
        links.set(macAddress, url);
      }
    }
  }
  return links;
}

/**
 * The clients that a file is about, whether it has entities or is an
 * associations file. Pull requests can be edited, so what isn't valid is
 * passed over.
 */
function macAddressesIn(content: string): string[] {
  return [...parseAllDocuments(content)].flatMap(document => {
    if (document.errors.length) {
      return [];
    }
    const value = document.toJS();
    const entries = Array.isArray(value?.entities) ? value.entities : [];
    return [
      value?.metadata?.annotations?.[UBIQUITI_CLIENT_MAC_ANNOTATION],
      ...entries.map((entry: any) => entry?.clientMac),
    ].flatMap(text => normalizeMacAddress(String(text)) ?? []);
  });
}

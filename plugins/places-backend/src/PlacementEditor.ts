import { LoggerService } from '@backstage/backend-plugin-api';
import {
  Entity,
  RELATION_PART_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotImplementedError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import {
  commitToBaseBranch,
  createBlobCache,
  createGithubClient,
  GithubClient,
  readGithubRepoFiles,
  RepoFile,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getLocatedIn,
  isPlace,
  LOCATED_IN_ANNOTATION,
} from '@beverts312/backstage-plugin-places-common';
import { PlacesRepo } from './config';
import { editPlacements } from './placements';

/** How often to try when something else in the repo changes at the same time. */
const ATTEMPTS = 4;

interface Snapshot {
  client: GithubClient;
  sha: string;
  files: RepoFile[];
}

/**
 * Changes which place in the catalog repo lists something, with a commit for each
 * change. Does not check permissions.
 */
export class PlacementEditor {
  private readonly withBlobCache = createBlobCache();

  constructor(
    private readonly options: {
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      repo?: PlacesRepo;
    },
  ) {}

  /** Throws if there is no repo to change. */
  get repo(): PlacesRepo {
    if (!this.options.repo) {
      throw new NotImplementedError(
        'What is in a place can only be changed when places.catalogRepo is configured',
      );
    }
    return this.options.repo;
  }

  /**
   * Puts an entity in a place, and takes it out of all others. Without
   * `placeRef`, it is in none after.
   *
   * @param entity - As it is in the catalog.
   */
  async setPlace(
    entity: Entity,
    placeRef: string | undefined,
    user: string,
  ): Promise<{ commitUrl?: string }> {
    const { logger } = this.options;
    const { repo } = this;
    if (isPlace(entity)) {
      throw new InputError(
        "A place can't be put in another. A room has its building in spec.parent",
      );
    }
    checkAnnotation(entity, placeRef);
    const entityRef = stringifyEntityRef(entity);
    const title = placeRef
      ? `Put ${entityRef} in ${placeRef}`
      : `Take ${entityRef} out of its place`;

    for (let attempt = 1; ; attempt++) {
      const { client, sha, files } = await this.read();
      const { changes, placeRefs } = editPlacements(files, {
        entityRef,
        placeRef,
        onSkip: message => logger.warn(`Left alone: ${message}`),
      });
      checkOtherPlaces(entity, placeRef, placeRefs);
      if (!changes.length) {
        return {};
      }
      try {
        const { url } = await this.github('commit to the catalog repo', () =>
          commitToBaseBranch({
            client,
            repo,
            baseSha: sha,
            changes,
            message: `${title}\n\nBy ${user} in Backstage.`,
            logger,
          }),
        );
        return { commitUrl: url };
      } catch (error) {
        // If there is a new commit, it starts again from that.
        if (!(error instanceof ConflictError) || attempt === ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  private read(): Promise<Snapshot> {
    const { repo } = this;
    return this.github('read the catalog repo', async () => {
      const client = this.withBlobCache(
        await createGithubClient({
          integrations: this.options.integrations,
          repoUrl: repo.url,
        }),
      );
      const { files, sha } = await readGithubRepoFiles({ client, repo });
      // As the catalog does, not those in folders in it.
      const isDirect = ({ path }: RepoFile) =>
        !path.slice(repo.path.length + 1).includes('/');
      return { client, sha, files: files.filter(isDirect) };
    });
  }

  /** The log says why GitHub failed, and the caller only that it did. */
  private async github<T>(what: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof ConflictError) {
        throw error;
      }
      this.options.logger.error(
        `Could not ${what} ${this.repo.url}: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
    }
  }
}

/** Its own annotation would keep it where it is, whatever places list. */
function checkAnnotation(entity: Entity, placeRef: string | undefined) {
  let locatedIn: string | undefined;
  try {
    locatedIn = getLocatedIn(entity);
  } catch {
    return; // It puts it nowhere. The catalog shows what is wrong.
  }
  if (locatedIn && locatedIn !== placeRef) {
    throw new InputError(
      `This says itself that it is in ${locatedIn}. Change its annotation ${LOCATED_IN_ANNOTATION} instead`,
    );
  }
}

/** Those that are kept somewhere else would still list it. */
function checkOtherPlaces(
  entity: Entity,
  placeRef: string | undefined,
  inRepo: Set<string>,
) {
  const locatedIn = (entity.relations ?? [])
    .filter(({ type }) => type === RELATION_PART_OF)
    .map(({ targetRef }) => targetRef)
    .find(
      ref => ref.startsWith('place:') && ref !== placeRef && !inRepo.has(ref),
    );
  if (locatedIn) {
    throw new InputError(
      `This is in ${locatedIn}, which is not in the catalog repo. Take it out there first`,
    );
  }
}

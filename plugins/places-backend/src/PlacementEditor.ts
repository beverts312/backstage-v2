import { LoggerService } from '@backstage/backend-plugin-api';
import { Entity, RELATION_PART_OF } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotFoundError,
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

/** What to put where. */
export interface Placement {
  entityRef: string;
  /** As it is in the catalog, if it is there. */
  entity?: Entity;
  /** Without it, it is in no place after. */
  placeRef?: string;
}

interface Snapshot {
  client: GithubClient;
  sha: string;
  files: RepoFile[];
}

/**
 * Changes which places in the catalog repo list things, with a commit for each change.
 * Does not check permissions.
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
   * Puts each entity in its place, and takes it out of all others, in one commit.
   * If one of them can't be, it changes nothing, and the error says which and why.
   */
  async setPlaces(
    placements: Placement[],
    user: string,
  ): Promise<{ commitUrl?: string }> {
    const { logger } = this.options;
    const { repo } = this;
    const byRef = new Map(
      placements.map(({ entityRef, placeRef }) => [entityRef, placeRef]),
    );

    for (let attempt = 1; ; attempt++) {
      const { client, sha, files } = await this.read();
      const { changes, places } = editPlacements(files, byRef, message =>
        logger.warn(`Left alone: ${message}`),
      );
      checkAll(placements, places);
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
            message: `${describe(placements)}\n\nBy ${user} in Backstage.`,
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

/** For the commit. */
function describe(placements: Placement[]): string {
  const lines = placements.map(({ entityRef, placeRef }) =>
    placeRef
      ? `Put ${entityRef} in ${placeRef}`
      : `Take ${entityRef} out of its place`,
  );
  return lines.length === 1
    ? lines[0]
    : [
        `Change where ${lines.length} things are`,
        '',
        ...lines.map(line => `- ${line}`),
      ].join('\n');
}

/** Throws one error for all that can't be done. */
function checkAll(
  placements: Placement[],
  places: ReadonlyMap<string, string | undefined>,
) {
  const errors = placements.flatMap(placement => {
    try {
      check(placement, places);
      return [];
    } catch (error) {
      return [error as Error];
    }
  });
  if (errors.length) {
    const message = errors.map(error => error.message).join('. ');
    throw errors.every(error => error instanceof NotFoundError)
      ? new NotFoundError(message)
      : new InputError(message);
  }
}

/** @param places - Those in the repo, with the mistakes in them. */
function check(
  { entity, entityRef, placeRef }: Placement,
  places: ReadonlyMap<string, string | undefined>,
) {
  if (!entity) {
    throw new NotFoundError(`${entityRef} is not in the catalog`);
  }
  if (isPlace(entity)) {
    throw new InputError(
      `${entityRef} can't be put in another place. A room has its building in spec.parent`,
    );
  }
  // Its own annotation would keep it where it is, whatever places list.
  const annotated = getAnnotated(entity);
  if (annotated && annotated !== placeRef) {
    throw new InputError(
      `${entityRef} says itself that it is in ${annotated}. Change its annotation ${LOCATED_IN_ANNOTATION} instead`,
    );
  }
  if (placeRef && !places.has(placeRef)) {
    throw new NotFoundError(
      `${entityRef} can't be put in ${placeRef}, which is not in the catalog repo`,
    );
  }
  const mistake = placeRef && places.get(placeRef);
  if (mistake) {
    throw new InputError(`${entityRef} can't be put there: ${mistake}`);
  }
  // Those that are kept somewhere else would still list it.
  const elsewhere = (entity.relations ?? [])
    .filter(({ type }) => type === RELATION_PART_OF)
    .map(({ targetRef }) => targetRef)
    .find(
      ref => ref.startsWith('place:') && ref !== placeRef && !places.has(ref),
    );
  if (elsewhere) {
    throw new InputError(
      `${entityRef} is in ${elsewhere}, which is not in the catalog repo. Take it out there first`,
    );
  }
}

function getAnnotated(entity: Entity): string | undefined {
  try {
    return getLocatedIn(entity);
  } catch {
    return undefined; // It puts it nowhere. The catalog shows what is wrong.
  }
}

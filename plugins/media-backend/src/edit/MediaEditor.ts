import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import {
  DEFAULT_NAMESPACE,
  Entity,
  getCompoundEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { ConflictError, InputError } from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  commitToBaseBranch,
  createGithubClient,
  getBranchSha,
  getEntityFromYaml,
  readGithubRepoFile,
  updateEntityInYaml,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getMediaAssetSpec,
  MediaAssetChange,
  MediaAssetSharing,
  MediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import { createHash } from 'crypto';
import { changeFields, EditableFields, Fields, readFields } from './fields';
import { EntityBucket } from '../EntityBucket';
import { guard } from '../guard';
import { Place, Places } from './places';

/** How often to try when something else in the repo changes too. */
const ATTEMPTS = 4;

type WritablePlace = Exclude<Place, { type: 'other' }>;

/** YAML as it is now. */
interface Snapshot {
  text: string;
  /** Writes it, if it is still the same. Throws a `ConflictError` if not. */
  write(text: string): Promise<{ commitUrl?: string }>;
}

export type EditInfo =
  | ({
      isEditable: true;
      version: string;
      source: string;
      url?: string;
    } & EditableFields)
  | { isEditable: false; source: string; url?: string; problem?: string };

export interface EditResult {
  /** The names of the fields that are different. */
  changed: string[];
  commitUrl?: string;
}

const gone = () =>
  new ConflictError('The YAML of this asset is not there any more');

const namespaceOf = ({ metadata }: Entity) =>
  metadata.namespace ?? DEFAULT_NAMESPACE;

function parse(text: string, entity: Entity) {
  const content = getEntityFromYaml(text, getCompoundEntityRef(entity)) as
    | Fields
    | undefined;
  if (!content) {
    throw new ConflictError('The YAML is now about another asset');
  }
  const fields = readFields(content, namespaceOf(entity));
  return {
    content,
    fields,
    // Without the files, so that a change to those is no conflict.
    version: createHash('sha256').update(JSON.stringify(fields)).digest('hex'),
  };
}

/** Reads and changes the YAML of assets, wherever it is. Does not check permissions. */
export class MediaEditor {
  private readonly places: Places;

  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      config: Config;
      /** If there is a `media.defaults.entityBucket`. */
      entities?: EntityBucket;
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
    },
  ) {
    this.places = new Places(options.config);
  }

  async get(entity: Entity): Promise<EditInfo> {
    const place = this.places.find(entity);
    const { source, url } = place;
    if (place.type === 'other') {
      return { isEditable: false, source, url };
    }
    const { text } = await this.readPlace(place, entity, '-');
    try {
      const { fields, version } = parse(text, entity);
      return { isEditable: true, version, ...fields, source, url };
    } catch (error) {
      if ((error as Error).name !== 'InputError') {
        throw error;
      }
      const problem = `It has a mistake. ${(error as Error).message}`;
      return { isEditable: false, source, url, problem };
    }
  }

  /**
   * @param version - As from `get`. If what it had has changed since, this throws a
   * `ConflictError`.
   * @param checkSharing - Gets the new owner and access, if they change. Can throw.
   */
  async update(
    entity: Entity,
    version: string,
    change: MediaAssetChange,
    user: string,
    checkSharing: (sharing: MediaAssetSharing) => Promise<void>,
  ): Promise<EditResult> {
    const place = this.places.find(entity);
    if (place.type === 'other') {
      throw new InputError(
        `Backstage can't change this asset. Its YAML is in ${place.source}`,
      );
    }
    for (let attempt = 1; ; attempt++) {
      const snapshot = await this.readPlace(place, entity, user);
      const now = parse(snapshot.text, entity);
      if (now.version !== version) {
        throw new ConflictError(
          'Someone else changed this asset in the meantime',
        );
      }
      const { content, changed } = changeFields(
        now.content,
        namespaceOf(entity),
        change,
      );
      if (!changed.length) {
        return { changed };
      }
      if (changed.includes('owner') || changed.includes('access')) {
        await checkSharing(change.sharing!);
      }
      const text = updateEntityInYaml(
        snapshot.text,
        getCompoundEntityRef(entity),
        content,
      );
      try {
        const { commitUrl } = await snapshot.write(text);
        return { changed, commitUrl };
      } catch (error) {
        // Often only its files, or another file in the repo.
        if ((error as Error).name !== 'ConflictError' || attempt === ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  /**
   * Changes fields of the spec that people don't edit in the form, such as the files. If
   * someone changes the YAML at the same time, `change` is called again with theirs.
   *
   * @param change - Gets the spec with refs in full, and as it is written. Gives the
   * fields to set. All others stay as they are written.
   */
  async updateSpec(
    entity: Entity,
    change: (spec: MediaAssetSpec, written: Fields) => Fields,
    user: string,
  ): Promise<void> {
    const place = this.places.find(entity);
    if (place.type === 'other') {
      throw new InputError(
        `Backstage can't change this asset. Its YAML is in ${place.source}`,
      );
    }
    for (let attempt = 1; ; attempt++) {
      const snapshot = await this.readPlace(place, entity, user);
      const { content } = parse(snapshot.text, entity);
      const parseSpec = (spec: unknown) => {
        const result = getMediaAssetSpec({ ...entity, spec: spec as any })!;
        if (!result.success) {
          throw new InputError(
            `The YAML of the asset would have a mistake: ${result.errors.join(
              '; ',
            )}`,
          );
        }
        return result.data;
      };
      const spec = {
        ...content.spec,
        ...change(parseSpec(content.spec), content.spec),
      };
      parseSpec(spec);
      const text = updateEntityInYaml(
        snapshot.text,
        getCompoundEntityRef(entity),
        { ...content, spec },
      );
      if (text === snapshot.text) {
        return;
      }
      try {
        await snapshot.write(text);
        return;
      } catch (error) {
        if ((error as Error).name !== 'ConflictError' || attempt === ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  private async readPlace(
    place: WritablePlace,
    entity: Entity,
    user: string,
  ): Promise<Snapshot> {
    if (place.type === 'git') {
      return this.readRepo(place, entity, user);
    }
    const { entities } = this.options;
    const { name } = place;
    const yaml = await entities!.read(name);
    if (!yaml) {
      throw gone();
    }
    return {
      text: yaml.text,
      write: async next => {
        await entities!.write(name, next, yaml.etag);
        return {};
      },
    };
  }

  private async readRepo(
    place: Extract<Place, { type: 'git' }>,
    entity: Entity,
    user: string,
  ): Promise<Snapshot> {
    const { repo, path, source } = place;
    const { auth, catalog, integrations, logger } = this.options;
    const { client, sha, text } = await guard(
      this.options.logger,
      `read ${source}`,
      async () => {
        const github = await createGithubClient({
          integrations,
          repoUrl: repo.url,
        });
        const commit = await getBranchSha({ client: github, repo });
        const file = await readGithubRepoFile({
          client: github,
          repo,
          path,
          sha: commit,
        });
        if (file === undefined) {
          throw gone();
        }
        return { client: github, sha: commit, text: file };
      },
    );
    return {
      text,
      write: async next => {
        const ref = stringifyEntityRef(entity);
        const { url } = await guard(logger, `commit to ${source}`, () =>
          commitToBaseBranch({
            client,
            repo,
            baseSha: sha,
            changes: [{ path, content: next }],
            message: `chore(media): change ${entity.metadata.name}\n\nBy ${user} in Backstage.`,
            logger,
          }),
        );
        try {
          const credentials = await auth.getOwnServiceCredentials();
          await catalog.refreshEntity(ref, { credentials });
        } catch (error) {
          // It is committed, and the catalog reads it later anyway.
          logger.warn(`Could not refresh ${ref}: ${error}`);
        }
        return { commitUrl: url };
      },
    };
  }
}

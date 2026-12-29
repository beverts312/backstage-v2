import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import {
  DEFAULT_NAMESPACE,
  Entity,
  getCompoundEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import {
  ConflictError,
  InputError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { EventsService } from '@backstage/plugin-events-node';
import {
  commitToBaseBranch,
  createGithubClient,
  getBranchSha,
  getEntityFromYaml,
  readGithubRepoFile,
  updateEntityInYaml,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  MediaAssetChange,
  MediaAssetSharing,
} from '@beverts312/backstage-plugin-media-common';
import {
  ANNOTATION_MEDIA_SCAN,
  MEDIA_YAML_CHANGED_TOPIC,
  MediaStoresService,
  MediaYamlChangedEvent,
} from '@beverts312/backstage-plugin-media-node';
import { createHash } from 'crypto';
import {
  changeFields,
  Defaults,
  EditableFields,
  Fields,
  readFields,
} from './fields';
import { Place, Places } from './places';

/** How often to try when a scan or something else in the repo writes too. */
const ATTEMPTS = 4;
const MAX_YAML_BYTES = 1024 * 1024;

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

/** YAML in a store has one entity, which can leave out its name. */
const refIn = (place: WritablePlace, entity: Entity) =>
  place.type === 'git' ? getCompoundEntityRef(entity) : undefined;

function parse(text: string, place: WritablePlace, entity: Entity) {
  const content = getEntityFromYaml(text, refIn(place, entity)) as
    | Fields
    | undefined;
  const name = content?.metadata?.name ?? entity.metadata.name;
  if (
    !content ||
    stringifyEntityRef({
      kind: String(content.kind),
      namespace: content.metadata?.namespace,
      name,
    }) !== stringifyEntityRef(entity)
  ) {
    throw new ConflictError('The YAML is now about another asset');
  }
  // YAML that a scan wrote has the defaults already, unless someone took them out.
  const isFromScan = Boolean(
    content.metadata?.annotations?.[ANNOTATION_MEDIA_SCAN],
  );
  const defaults: Defaults =
    place.type === 'store' && !isFromScan ? place.defaults : {};
  const fields = readFields(content, namespaceOf(entity), defaults);
  return {
    content,
    defaults,
    fields,
    // Without the files, so that a scan that adds some is no conflict.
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
      events: EventsService;
      integrations: ScmIntegrationRegistry;
      logger: LoggerService;
      stores: MediaStoresService;
    },
  ) {
    this.places = new Places(options.config, options.stores);
  }

  async get(entity: Entity): Promise<EditInfo> {
    const place = await this.places.find(entity);
    const { source, url } = place;
    if (place.type === 'other') {
      const { problem } = place;
      return { isEditable: false, source, url, problem };
    }
    const { text } = await this.read(place, entity, '-');
    try {
      const { fields, version } = parse(text, place, entity);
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
    const place = await this.places.find(entity);
    if (place.type === 'other') {
      throw new InputError(
        `Backstage can't change this asset. Its YAML is in ${place.source}`,
      );
    }
    for (let attempt = 1; ; attempt++) {
      const snapshot = await this.read(place, entity, user);
      const now = parse(snapshot.text, place, entity);
      if (now.version !== version) {
        throw new ConflictError(
          'Someone else changed this asset in the meantime',
        );
      }
      const { content, changed } = changeFields(
        now.content,
        namespaceOf(entity),
        change,
        now.defaults,
      );
      if (!changed.length) {
        return { changed };
      }
      if (changed.includes('owner') || changed.includes('access')) {
        await checkSharing(change.sharing!);
      }
      const text = updateEntityInYaml(
        snapshot.text,
        refIn(place, entity),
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

  private read(
    place: WritablePlace,
    entity: Entity,
    user: string,
  ): Promise<Snapshot> {
    return place.type === 'store'
      ? this.readStore(place)
      : this.readRepo(place, entity, user);
  }

  private async readStore(
    place: Extract<Place, { type: 'store' }>,
  ): Promise<Snapshot> {
    const { store: name, path, scanId, source } = place;
    const { stores, events, logger } = this.options;
    const { etag, text } = await this.guard(`read ${source}`, async () => {
      const store = await stores.store(name);
      const info = await store.head(path);
      if (!info) {
        throw gone();
      }
      if (info.size > MAX_YAML_BYTES) {
        throw new InputError('The YAML of this asset is too big');
      }
      const chunks: Buffer[] = [];
      for await (const chunk of await store.read(path)) {
        chunks.push(chunk);
      }
      return { etag: info.etag, text: Buffer.concat(chunks).toString('utf8') };
    });
    return {
      text,
      write: async next => {
        const written = await this.guard(`write ${source}`, async () =>
          (
            await stores.store(name)
          ).put(path, Buffer.from(next), {
            contentType: 'application/yaml',
            ifMatch: etag,
          }),
        );
        const eventPayload: MediaYamlChangedEvent = {
          scanId,
          store: name,
          path,
          etag: written.etag,
        };
        await events
          .publish({ topic: MEDIA_YAML_CHANGED_TOPIC, eventPayload })
          .catch(error =>
            // It is written, and the next scan reads it.
            logger.warn(`Could not ask scan ${scanId} to run: ${error}`),
          );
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
    const { client, sha, text } = await this.guard(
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
        const { url } = await this.guard(`commit to ${source}`, () =>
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

  /**
   * The log says why it failed, and the caller only that it did, except for what they
   * can do something about.
   */
  private async guard<T>(what: string, action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      const { name, message } = error as Error;
      if (name === 'ConflictError' || name === 'InputError') {
        throw error;
      }
      this.options.logger.error(`Could not ${what}: ${message}`);
      throw new ServiceUnavailableError(`Could not ${what}. Try again later.`);
    }
  }
}

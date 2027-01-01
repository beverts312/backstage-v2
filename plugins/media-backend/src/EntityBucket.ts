import { LoggerService } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { EventsService } from '@backstage/plugin-events-node';
import {
  getMediaCollectionPath,
  getMediaEntityPath,
  MEDIA_COLLECTIONS_FOLDER,
  MEDIA_ENTITIES_CHANGED_TOPIC,
  MEDIA_ENTITIES_FOLDER,
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { guard } from './guard';

/** As in the catalog module, which leaves out bigger files. */
const MAX_YAML_BYTES = 1024 * 1024;

/** What can be in the bucket. */
export type EntityType = 'asset' | 'collection';

const PLACES = {
  asset: { folder: MEDIA_ENTITIES_FOLDER, getPath: getMediaEntityPath },
  collection: {
    folder: MEDIA_COLLECTIONS_FOLDER,
    getPath: getMediaCollectionPath,
  },
};

/**
 * The YAML of assets and collections in the default entity bucket. Each has a folder there. After
 * each change, the catalog is asked to read it again.
 */
export class EntityBucket {
  constructor(
    private readonly options: {
      /** The entity ref of the bucket. */
      ref: string;
      stores: MediaStoresService;
      events: EventsService;
      logger: LoggerService;
    },
  ) {}

  /** Where the YAML of an asset or collection is, for people. */
  describe(name: string, type: EntityType = 'asset'): string {
    return `${this.options.ref}: ${PLACES[type].getPath(name)}`;
  }

  /** Throws if the bucket can't be used, and says why. */
  async check(): Promise<void> {
    const { ref, logger } = this.options;
    await guard(logger, `open ${ref}`, () => this.open(), {
      showNotFound: true,
    });
  }

  /** Whether there is anything in the folder of that name. */
  async has(name: string, type: EntityType = 'asset'): Promise<boolean> {
    return this.guard(`look for ${this.describe(name, type)}`, async () => {
      const { files, folders, nextPageToken } = await (
        await this.open()
      ).list({ folder: `${PLACES[type].folder}/${name}`, maxResults: 1 });
      return Boolean(files.length || folders.length || nextPageToken);
    });
  }

  /** The YAML of an asset. Undefined if there is none. */
  async read(
    name: string,
  ): Promise<{ etag: string; text: string } | undefined> {
    return this.guard(`read ${this.describe(name)}`, async () => {
      const store = await this.open();
      const path = getMediaEntityPath(name);
      const info = await store.head(path);
      if (!info) {
        return undefined;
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
  }

  /**
   * Throws a `ConflictError` if the YAML there doesn't have this `etag`, or with `null`,
   * if there is any.
   */
  async write(
    name: string,
    text: string,
    etag: string | null,
    type: EntityType = 'asset',
  ): Promise<void> {
    await this.guard(`write ${this.describe(name, type)}`, async () => {
      const store = await this.open();
      await store.put(PLACES[type].getPath(name), Buffer.from(text), {
        contentType: 'application/yaml',
        ifMatch: etag,
      });
    });
    const { events, logger } = this.options;
    try {
      await events.publish({
        topic: MEDIA_ENTITIES_CHANGED_TOPIC,
        eventPayload: {},
      });
    } catch (error) {
      // It is written, and the catalog reads it later anyway.
      logger.warn(`Could not tell the catalog about ${name}: ${error}`);
    }
  }

  private async open(): Promise<MediaStore> {
    const { ref, stores } = this.options;
    const store = await stores.store(ref);
    if (store.isPublic) {
      throw new InputError(
        `${ref} is public, so it can't be the default entity bucket: people could read who may see which asset`,
      );
    }
    return store;
  }

  private guard<T>(what: string, action: () => Promise<T>) {
    return guard(this.options.logger, what, action);
  }
}

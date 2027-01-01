import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { Entity } from '@backstage/catalog-model';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { EventsService } from '@backstage/plugin-events-node';
import {
  MEDIA_ASSET_KIND,
  MEDIA_COLLECTION_KIND,
} from '@beverts312/backstage-plugin-media-common';
import {
  createMediaCollectionLocation,
  createMediaEntityLocation,
  getMediaCollectionPath,
  getMediaEntityPath,
  MEDIA_COLLECTIONS_FOLDER,
  MEDIA_ENTITIES_CHANGED_TOPIC,
  MEDIA_ENTITIES_FOLDER,
  MediaFileInfo,
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { parseMediaEntity } from './parseMediaEntity';

/** What the bucket has, each in a folder of its own. */
const PLACES = [
  {
    kind: MEDIA_ASSET_KIND,
    folder: MEDIA_ENTITIES_FOLDER,
    getPath: getMediaEntityPath,
    getLocation: createMediaEntityLocation,
  },
  {
    kind: MEDIA_COLLECTION_KIND,
    folder: MEDIA_COLLECTIONS_FOLDER,
    getPath: getMediaCollectionPath,
    getLocation: createMediaCollectionLocation,
  },
] as const;

/** Far more than an asset needs. A bigger file is treated as broken. */
const MAX_BYTES = 1024 * 1024;
/** How many files to download at the same time. */
const CONCURRENCY = 5;
/** When Backstage starts, the catalog can't say yet which buckets there are. */
const START_ATTEMPTS = 12;
const START_RETRY_MS = 5_000;

/** A file in the bucket that should have an entity. */
interface EntityFile {
  info: MediaFileInfo;
  name: string;
  place: (typeof PLACES)[number];
}

/** What is known of a file, as of one version of it. */
interface KnownEntity {
  etag: string;
  /** From its last good version. Without one, undefined. */
  entity?: Entity;
  /** What is wrong with this version. */
  problem?: string;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Provides the assets and collections whose YAML is in the default entity bucket, each in
 * a folder with its name. Nothing else in the bucket is read.
 */
export class EntityBucketProvider implements EntityProvider {
  private readonly logger: LoggerService;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();
  /** By the path of the file, as an asset and a collection can have the same name. */
  private readonly known = new Map<string, KnownEntity>();
  /** Whether this process has replaced all entities at least once. */
  private hasReplaced = false;
  /** What the log says already. */
  private reported = new Set<string>();

  constructor(
    private readonly options: {
      /** Its entity ref. */
      bucket: string;
      events: EventsService;
      logger: LoggerService;
      stores: MediaStoresService;
      taskRunner: SchedulerServiceTaskRunner;
    },
  ) {
    this.logger = options.logger.child({ target: this.getProviderName() });
  }

  getProviderName() {
    // Not with the bucket, so that another one replaces the assets of this one.
    return 'media-entity-bucket';
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    // Not awaited, as the catalog only starts after this.
    this.start();
    await this.options.events.subscribe({
      id: this.getProviderName(),
      topics: [MEDIA_ENTITIES_CHANGED_TOPIC],
      onEvent: async () => {
        // Not awaited, as whoever wrote it doesn't need to wait for this.
        this.sync().catch(error => this.logError(error));
      },
    });
    await this.options.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: signal => this.sync(signal),
    });
  }

  /**
   * Makes the catalog match the bucket. A broken file keeps its last good version. If the
   * bucket or a file can't be read, this throws and all entities stay as they are.
   */
  sync(signal?: AbortSignal): Promise<void> {
    // One at a time, so an older one never replaces a newer one.
    const next = this.last.then(() => this.syncNow(signal));
    this.last = next.catch(() => {});
    return next;
  }

  /** The schedule may not be due for a while after a restart. */
  private async start() {
    for (let attempt = 1; !this.hasReplaced; attempt++) {
      try {
        await this.sync();
        return;
      } catch (error) {
        if (attempt === START_ATTEMPTS) {
          this.logError(error);
          return;
        }
      }
      await new Promise<void>(resolve => {
        // Not a reason for Backstage to keep running.
        setTimeout(resolve, START_RETRY_MS).unref();
      });
    }
  }

  private logError(error: unknown) {
    this.logger.error(
      `Could not read the assets and collections in ${
        this.options.bucket
      }, so they stay as they are: ${messageOf(error)}`,
    );
  }

  private async syncNow(signal?: AbortSignal) {
    const { bucket, stores } = this.options;
    const store = await stores.store(bucket);
    if (store.isPublic) {
      throw new Error(
        'It is public, so it says to everyone who may see which asset',
      );
    }
    const files = await this.list(store, signal);
    await this.update(store, files, signal);
    for (const path of this.known.keys()) {
      if (!files.has(path)) {
        this.known.delete(path);
      }
    }

    const known = [...this.known.values()];
    const locationKey = this.getProviderName();
    const deferred = known.flatMap(({ entity }) =>
      entity ? [{ entity, locationKey }] : [],
    );
    signal?.throwIfAborted();
    // From before this process, the catalog may have a good version of a file that is
    // broken now, so nothing can be removed until all have been replaced once.
    if (this.hasReplaced || known.every(({ entity }) => entity)) {
      await this.connection!.applyMutation({
        type: 'full',
        entities: deferred,
      });
      this.hasReplaced = true;
    } else {
      await this.connection!.applyMutation({
        type: 'delta',
        added: deferred,
        removed: [],
      });
    }
    this.report(deferred.length);
  }

  /** The YAML files, by their path. */
  private async list(store: MediaStore, signal?: AbortSignal) {
    const files = new Map<string, EntityFile>();
    for (const place of PLACES) {
      let pageToken: string | undefined;
      do {
        signal?.throwIfAborted();
        const page = await store.list({
          folder: place.folder,
          recursive: true,
          pageToken,
        });
        for (const info of page.files) {
          const name = info.path.split('/')[1];
          if (info.path === place.getPath(name)) {
            files.set(info.path, { info, name, place });
          }
        }
        pageToken = page.nextPageToken;
      } while (pageToken);
    }
    return files;
  }

  /** Reads the files that have changed. */
  private async update(
    store: MediaStore,
    files: Map<string, EntityFile>,
    signal?: AbortSignal,
  ) {
    const changed = [...files.values()].filter(
      ({ info }) => this.known.get(info.path)?.etag !== info.etag,
    );
    while (changed.length) {
      signal?.throwIfAborted();
      await Promise.all(
        changed.splice(0, CONCURRENCY).map(file => this.read(store, file)),
      );
    }
  }

  private async read(store: MediaStore, { info, name, place }: EntityFile) {
    const { etag, path, size } = info;
    const before = this.known.get(path)?.entity;
    if (size > MAX_BYTES) {
      const problem = `It has more than ${MAX_BYTES} bytes`;
      this.known.set(path, { etag, entity: before, problem });
      return;
    }
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of await store.read(path)) {
        chunks.push(chunk);
      }
    } catch (error) {
      if ((error as Error).name === 'NotFoundError') {
        this.known.delete(path); // Since it was listed.
        return;
      }
      throw error;
    }
    try {
      const entity = parseMediaEntity(Buffer.concat(chunks).toString('utf8'), {
        kind: place.kind,
        name,
        location: place.getLocation(this.options.bucket, name),
      });
      this.known.set(path, { etag, entity });
    } catch (error) {
      const problem = messageOf(error);
      this.known.set(path, { etag, entity: before, problem });
    }
  }

  /** Says what is new, so that the log doesn't repeat itself every few minutes. */
  private report(count: number) {
    const { bucket } = this.options;
    const lines = new Set([
      `${count} assets and collections are from ${bucket}`,
    ]);
    for (const [path, { entity, problem }] of this.known) {
      if (problem) {
        lines.add(
          `${path} in ${bucket} is broken${
            entity ? ', so its last good version is used' : ''
          }: ${problem}`,
        );
      }
    }
    if (!this.hasReplaced) {
      lines.add(
        `No asset or collection from ${bucket} is removed until all of them can be read`,
      );
    }
    [...lines].forEach((line, i) => {
      if (!this.reported.has(line)) {
        this.logger[i ? 'warn' : 'info'](line);
      }
    });
    this.reported = lines;
  }
}

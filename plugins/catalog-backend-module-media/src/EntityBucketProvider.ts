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
  createMediaEntityLocation,
  getMediaEntityPath,
  MEDIA_ENTITIES_CHANGED_TOPIC,
  MEDIA_ENTITIES_FOLDER,
  MediaFileInfo,
  MediaStore,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { parseAsset } from './parseAsset';

/** Far more than an asset needs. A bigger file is treated as broken. */
const MAX_BYTES = 1024 * 1024;
/** How many files to download at the same time. */
const CONCURRENCY = 5;
/** When Backstage starts, the catalog can't say yet which buckets there are. */
const START_ATTEMPTS = 12;
const START_RETRY_MS = 5_000;

/** What is known of a file, as of one version of it. */
interface KnownAsset {
  etag: string;
  /** From its last good version. Without one, undefined. */
  entity?: Entity;
  /** What is wrong with this version. */
  problem?: string;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Provides the assets whose YAML is in the default entity bucket, each in a folder with
 * its name. Nothing else in the bucket is read.
 */
export class EntityBucketProvider implements EntityProvider {
  private readonly logger: LoggerService;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();
  /** By the name of the asset. */
  private readonly known = new Map<string, KnownAsset>();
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
   * bucket or a file can't be read, this throws and all assets stay as they are.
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
      `Could not read the assets in ${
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
    for (const name of this.known.keys()) {
      if (!files.has(name)) {
        this.known.delete(name);
      }
    }

    const assets = [...this.known.values()];
    const locationKey = this.getProviderName();
    const deferred = assets.flatMap(({ entity }) =>
      entity ? [{ entity, locationKey }] : [],
    );
    signal?.throwIfAborted();
    // From before this process, the catalog may have a good version of a file that is
    // broken now, so nothing can be removed until all have been replaced once.
    if (this.hasReplaced || assets.every(({ entity }) => entity)) {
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

  /** The YAML files, by the name of the asset. */
  private async list(store: MediaStore, signal?: AbortSignal) {
    const files = new Map<string, MediaFileInfo>();
    let pageToken: string | undefined;
    do {
      signal?.throwIfAborted();
      const page = await store.list({
        folder: MEDIA_ENTITIES_FOLDER,
        recursive: true,
        pageToken,
      });
      for (const file of page.files) {
        const name = file.path.split('/')[1];
        if (file.path === getMediaEntityPath(name)) {
          files.set(name, file);
        }
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  /** Reads the files that have changed. */
  private async update(
    store: MediaStore,
    files: Map<string, MediaFileInfo>,
    signal?: AbortSignal,
  ) {
    const changed = [...files].filter(
      ([name, { etag }]) => this.known.get(name)?.etag !== etag,
    );
    while (changed.length) {
      signal?.throwIfAborted();
      await Promise.all(
        changed
          .splice(0, CONCURRENCY)
          .map(([name, file]) => this.read(store, name, file)),
      );
    }
  }

  private async read(store: MediaStore, name: string, file: MediaFileInfo) {
    const { etag, path, size } = file;
    const before = this.known.get(name)?.entity;
    if (size > MAX_BYTES) {
      const problem = `It has more than ${MAX_BYTES} bytes`;
      this.known.set(name, { etag, entity: before, problem });
      return;
    }
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of await store.read(path)) {
        chunks.push(chunk);
      }
    } catch (error) {
      if ((error as Error).name === 'NotFoundError') {
        this.known.delete(name); // Since it was listed.
        return;
      }
      throw error;
    }
    try {
      const entity = parseAsset(Buffer.concat(chunks).toString('utf8'), {
        name,
        location: createMediaEntityLocation(this.options.bucket, name),
      });
      this.known.set(name, { etag, entity });
    } catch (error) {
      const problem = messageOf(error);
      this.known.set(name, { etag, entity: before, problem });
    }
  }

  /** Says what is new, so that the log doesn't repeat itself every few minutes. */
  private report(count: number) {
    const { bucket } = this.options;
    const lines = new Set([`${count} assets are from ${bucket}`]);
    for (const [name, { entity, problem }] of this.known) {
      if (problem) {
        lines.add(
          `${getMediaEntityPath(name)} in ${bucket} is broken${
            entity ? ', so its last good version is used' : ''
          }: ${problem}`,
        );
      }
    }
    if (!this.hasReplaced) {
      lines.add(
        `No asset from ${bucket} is removed until all of them can be read`,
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

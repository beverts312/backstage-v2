import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { EventsService } from '@backstage/plugin-events-node';
import {
  GCS_OBJECTS_CHANGED_TOPIC,
  GcsBucket,
  GcsObjectInfo,
  GcsObjectsChangedPayload,
  GcsService,
} from '@beverts312/backstage-plugin-gcs-node';
import { GcsProviderConfig } from './config';
import { fileUrl, isAllowed, isMatch, listFiles, parseFile } from './files';

/** How many files to download at the same time. */
const CONCURRENCY = 5;
/** Far more than entities need. A bigger file is treated as broken. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** What is known of a file, as of one version of it. */
interface KnownFile {
  etag: string;
  /** From its last good version. Without one, undefined. */
  entities?: Entity[];
  /** What is wrong with this version. */
  problem?: string;
}

/**
 * Provides the entities in the YAML files of a bucket that match a pattern.
 *
 * @public
 */
export class GcsEntityProvider implements EntityProvider {
  private readonly bucket: GcsBucket;
  private readonly config: GcsProviderConfig;
  private readonly events?: EventsService;
  private readonly logger: LoggerService;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();
  private readonly known = new Map<string, KnownFile>();
  /** Whether this process has replaced all entities at least once. */
  private hasReplaced = false;
  /** Files that a plugin said it changed, and that weren't there at the last scan. */
  private readonly changed = new Set<string>();

  constructor(options: {
    config: GcsProviderConfig;
    /** To also scan when a plugin says that it changed a file. */
    events?: EventsService;
    gcs: GcsService;
    logger: LoggerService;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.config = options.config;
    this.events = options.events;
    this.bucket = options.gcs.bucket(options.config.bucket);
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.taskRunner = options.taskRunner;
  }

  getProviderName() {
    return `gcs-provider:${this.config.id}`;
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    // The schedule may not be due for a while after a restart.
    this.sync().catch(error =>
      this.logger.error('Could not update the entities', error),
    );
    await this.events?.subscribe({
      id: this.getProviderName(),
      topics: [GCS_OBJECTS_CHANGED_TOPIC],
      onEvent: async ({ eventPayload }) =>
        this.onChanged(eventPayload as GcsObjectsChangedPayload),
    });
    await this.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: signal => this.sync(signal),
    });
  }

  /**
   * Makes the catalog match the bucket. Broken files keep the entities of their
   * last good version. If the bucket or a file can't be read, this throws and
   * all entities stay as they are.
   */
  sync(signal?: AbortSignal): Promise<void> {
    // One at a time, so an older scan never replaces a newer one.
    const next = this.last.then(() => this.syncNow(signal));
    this.last = next.catch(() => {});
    return next;
  }

  /** Scans if any of the files is one of this provider. Doesn't wait for it. */
  private onChanged({ bucket, objects }: GcsObjectsChangedPayload) {
    const { name, prefix } = this.bucket;
    const files = objects
      .filter(object => bucket === name && object.startsWith(prefix))
      .map(object => object.slice(prefix.length))
      .filter(key => isMatch(key, this.config.pattern));
    if (files.length) {
      files.forEach(file => this.changed.add(file));
      this.sync().catch(error =>
        this.logger.error('Could not update the entities', error),
      );
    }
  }

  private async syncNow(signal?: AbortSignal) {
    const { bucket, pattern } = this.config;
    const objects = await listFiles(this.bucket, pattern, signal);
    const downloaded = await this.update(objects, signal);
    // Without those that were deleted since they were listed.
    const files = objects
      .map(({ key }) => key)
      .filter(key => this.known.has(key));
    files.forEach(file => this.changed.delete(file));
    // Unless plugins deleted all there was, more likely a mistake in the pattern or
    // prefix than a bucket that was emptied, and using it would remove every entity.
    const wasEmptied =
      this.hasReplaced &&
      this.known.size > 0 &&
      [...this.known.keys()].every(file => this.changed.has(file));
    if (!files.length && !wasEmptied) {
      this.logger.warn(
        `No file in bucket ${bucket} matches '${pattern}', so the entities are kept`,
      );
      return;
    }

    const broken = files.filter(file => this.known.get(file)!.problem);
    for (const file of broken) {
      const { entities, problem } = this.known.get(file)!;
      this.logger.error(
        `${file} is broken${
          entities ? ', so its last good version is used' : ''
        }: ${problem}`,
      );
    }
    // From before this process, the catalog may have entities of a file that
    // is broken now. Which ones isn't known, so nothing can be removed. Once
    // all have been replaced, a file with no good version never had any there.
    const unknown = this.hasReplaced
      ? []
      : broken.filter(file => !this.known.get(file)!.entities);

    const entities = this.select(files);
    const locationKey = this.getProviderName();
    const deferred = entities.map(entity => ({ entity, locationKey }));
    signal?.throwIfAborted();
    if (unknown.length) {
      this.logger.warn(
        `No entity is removed until these files are fixed or deleted: ${unknown.join(
          ', ',
        )}`,
      );
      await this.connection!.applyMutation({
        type: 'delta',
        added: deferred,
        removed: [],
      });
    } else {
      await this.connection!.applyMutation({
        type: 'full',
        entities: deferred,
      });
      this.hasReplaced = true;
    }

    const current = new Set(files);
    for (const file of this.known.keys()) {
      if (!current.has(file)) {
        this.known.delete(file);
      }
    }
    this.logger.info(
      `Scanned bucket ${bucket}: ${files.length} files, ${downloaded} downloaded, ${broken.length} broken, ${entities.length} entities`,
    );
  }

  /**
   * Reads the files that changed since the last scan, and gives how many it
   * downloaded. What was read is remembered even if another one fails.
   */
  private async update(
    objects: GcsObjectInfo[],
    signal?: AbortSignal,
  ): Promise<number> {
    const changed = objects.filter(
      ({ key, etag }) => this.known.get(key)?.etag !== etag,
    );
    let downloaded = 0;
    let failure: { error: unknown } | undefined;
    const worker = async () => {
      while (changed.length && !failure) {
        const object = changed.shift()!;
        try {
          signal?.throwIfAborted();
          if (await this.read(object)) {
            downloaded++;
          }
        } catch (error) {
          failure ??= { error };
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (failure) {
      throw failure.error;
    }
    return downloaded;
  }

  /** Remembers what is in a file now, and gives whether it was downloaded. */
  private async read({ key, etag, size }: GcsObjectInfo): Promise<boolean> {
    const entities = this.known.get(key)?.entities;
    if (size > MAX_FILE_BYTES) {
      const problem = `it has ${size} bytes, over the limit of ${MAX_FILE_BYTES}`;
      this.known.set(key, { etag, entities, problem });
      return false;
    }
    let data: Buffer;
    try {
      data = await this.bucket.download(key);
    } catch (error) {
      if ((error as Error).name === 'NotFoundError') {
        this.known.delete(key);
        return false;
      }
      throw error;
    }
    try {
      this.known.set(key, {
        etag,
        entities: parseFile(data, fileUrl(this.bucket, key)),
      });
    } catch (error) {
      const problem = (error as Error).message;
      this.known.set(key, { etag, entities, problem });
    }
    return true;
  }

  /** The entities to supply: allowed, and each one once. */
  private select(files: string[]): Entity[] {
    const selected = new Map<string, { entity: Entity; file: string }>();
    for (const file of files) {
      for (const entity of this.known.get(file)!.entities ?? []) {
        const ref = stringifyEntityRef(entity);
        const first = selected.get(ref);
        if (!isAllowed(entity, this.config.allow)) {
          this.logger.warn(
            `Left out ${ref} in ${file}, as this provider doesn't allow it`,
          );
        } else if (first) {
          this.logger.warn(
            `Left out ${ref} in ${file}, as it is already in ${first.file}`,
          );
        } else {
          selected.set(ref, { entity, file });
        }
      }
    }
    return [...selected.values()].map(({ entity }) => entity);
  }
}

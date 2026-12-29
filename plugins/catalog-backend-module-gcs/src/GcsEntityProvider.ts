import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { GcsBucket, GcsService } from '@beverts312/backstage-plugin-gcs-node';
import { GcsProviderConfig } from './config';
import { fileUrl, isAllowed, listFiles, parseFile } from './files';

/**
 * Provides the entities in the YAML files of a bucket that match a pattern.
 *
 * @public
 */
export class GcsEntityProvider implements EntityProvider {
  private readonly bucket: GcsBucket;
  private readonly config: GcsProviderConfig;
  private readonly logger: LoggerService;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();

  constructor(options: {
    config: GcsProviderConfig;
    gcs: GcsService;
    logger: LoggerService;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.config = options.config;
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
    await this.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: signal => this.sync(signal),
    });
  }

  /**
   * Makes the catalog match the bucket. If anything in it can't be read, this
   * throws and all entities stay as they are.
   */
  sync(signal?: AbortSignal): Promise<void> {
    // One at a time, so an older scan never replaces a newer one.
    const next = this.last.then(() => this.syncNow(signal));
    this.last = next.catch(() => {});
    return next;
  }

  private async syncNow(signal?: AbortSignal) {
    const { bucket, pattern } = this.config;
    const files = await listFiles(this.bucket, pattern, signal);
    // More likely a mistake in the pattern or prefix than a bucket that was
    // emptied, and using it would remove every entity.
    if (!files.length) {
      this.logger.warn(
        `No file in bucket ${bucket} matches '${pattern}', so the entities are kept`,
      );
      return;
    }

    const entities = this.select(await this.readFiles(files, signal));
    signal?.throwIfAborted();
    const locationKey = this.getProviderName();
    await this.connection!.applyMutation({
      type: 'full',
      entities: entities.map(entity => ({ entity, locationKey })),
    });
    this.logger.info(
      `Provided ${entities.length} entities from ${files.length} files in bucket ${bucket}`,
    );
  }

  private async readFiles(
    files: string[],
    signal?: AbortSignal,
  ): Promise<Map<string, Entity[]>> {
    const read = new Map<string, Entity[]>();
    let broken = 0;
    for (const file of files) {
      signal?.throwIfAborted();
      const data = await this.bucket.download(file);
      try {
        read.set(file, parseFile(data, fileUrl(this.bucket, file)));
      } catch (error) {
        // Go on, to report all broken files at once.
        broken++;
        this.logger.error(
          `Could not read ${file}: ${(error as Error).message}`,
        );
      }
    }
    if (broken) {
      throw new Error(
        `${broken} of ${files.length} files in bucket ${this.config.bucket} are broken, so the entities are kept`,
      );
    }
    return read;
  }

  /** The entities to supply: allowed, and each one once. */
  private select(files: Map<string, Entity[]>): Entity[] {
    const selected = new Map<string, { entity: Entity; file: string }>();
    for (const [file, entities] of files) {
      for (const entity of entities) {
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

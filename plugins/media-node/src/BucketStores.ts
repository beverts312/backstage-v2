import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError, ServiceUnavailableError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';
import {
  BucketLocation,
  getFilesystemMounts,
} from '@beverts312/backstage-plugin-storage-common';
import { StorageService } from '@beverts312/backstage-plugin-storage-node';
import {
  createOpenBucketCheck,
  isFrom,
  readBucketEntity,
  readBucketLocations,
  readLocation,
} from './bucketEntities';
import { openMediaBucket } from './openMediaBucket';
import { MediaBucketTarget, MediaStore } from './types';

/** How soon a change in the catalog counts. */
const FRESH_MS = 15_000;
/** How long to wait after the catalog didn't answer. */
const RETRY_MS = 5_000;

type Stores = Map<string, () => Promise<MediaStore>>;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Whether it is the entity ref of a bucket, and not the name of a store. */
export const isBucketRef = (store: string) => store.includes(':');

const namesOf = (stores: Stores) =>
  [...stores.keys()].filter(key => !isBucketRef(key));

/**
 * The buckets in the catalog as stores: each one under its entity ref, and those with
 * `spec.media` also under the name there. File systems that this Backstage mounts are
 * stores under their entity ref.
 */
export class BucketStores {
  private readonly locations: string[];
  private readonly isOpen: ReturnType<typeof createOpenBucketCheck>;
  private stores?: Stores;
  private filesystems: string[] = [];
  private nextAt = 0;
  private loading?: Promise<void>;
  private lastError?: unknown;
  private readonly opened = new Map<string, MediaStore>();
  /** What the log says already. */
  private reported = new Set<string>();

  constructor(
    private readonly options: {
      config: Config;
      /** The stores in the config, which go first. */
      taken: string[];
      auth: AuthService;
      catalog: CatalogService;
      storage: StorageService;
      logger?: LoggerService;
    },
  ) {
    this.locations = readBucketLocations(options.config);
    this.isOpen = createOpenBucketCheck(options.config);
  }

  /** Whether anything in the catalog can be a store. If not, the catalog is never asked. */
  get isOn(): boolean {
    return this.locations.length > 0 || this.options.storage.hasFilesystems;
  }

  async find(store: string): Promise<MediaStore | undefined> {
    return (await this.get()).get(
      isBucketRef(store) ? store.toLocaleLowerCase('en-US') : store,
    )?.();
  }

  /** The names, without those that only have an entity ref. */
  async list(): Promise<string[]> {
    return namesOf(await this.get());
  }

  /** The entity refs of the file systems. */
  async listFilesystems(): Promise<string[]> {
    await this.get();
    return this.filesystems;
  }

  /** What the catalog says, or what it last said if it can't be reached. */
  private async get(): Promise<Stores> {
    if (!this.isOn) {
      return new Map();
    }
    if (Date.now() >= this.nextAt) {
      this.loading ??= this.load().finally(() => {
        this.loading = undefined;
      });
      await this.loading;
    }
    if (!this.stores) {
      throw new ServiceUnavailableError(
        `The catalog can't say which buckets are media stores: ${messageOf(
          this.lastError,
        )}`,
      );
    }
    return this.stores;
  }

  private async load() {
    const problems = new Set<string>();
    try {
      this.stores = await this.read(problems);
      this.nextAt = Date.now() + FRESH_MS;
    } catch (error) {
      this.lastError = error;
      this.nextAt = Date.now() + RETRY_MS;
      // When Backstage starts, the catalog isn't there yet.
      if (this.stores) {
        problems.add(
          `Could not ask the catalog for media stores, so they stay as they are: ${messageOf(
            error,
          )}`,
        );
      }
    }
    for (const problem of problems) {
      if (!this.reported.has(problem)) {
        this.options.logger?.warn(problem);
      }
    }
    this.reported = problems;
  }

  private async read(problems: Set<string>): Promise<Stores> {
    const { auth, catalog, storage, taken, logger } = this.options;
    const credentials = await auth.getOwnServiceCredentials();
    const { items } = await catalog.getEntities(
      {
        filter: { kind: 'Resource', 'spec.type': ['bucket', 'filesystem'] },
        fields: ['kind', 'metadata', 'spec'],
      },
      { credentials },
    );
    const buckets: Array<{
      ref: string;
      entity: Entity;
      location?: BucketLocation;
      problem?: unknown;
    }> = [];
    const stores: Stores = new Map();
    const filesystems: string[] = [];
    for (const entity of items) {
      const ref = stringifyEntityRef(entity);
      if (entity.spec?.type === 'filesystem') {
        // From any location, as the config says which folders can be opened.
        const folder = storage.openFilesystem(getFilesystemMounts(entity));
        if (folder) {
          stores.set(ref, async () => folder);
          filesystems.push(ref);
        }
      } else if (isFrom(this.locations, entity)) {
        try {
          buckets.push({ ref, entity, location: readLocation(entity) });
        } catch (problem) {
          buckets.push({ ref, entity, problem });
        }
      } else if (entity.spec?.media !== undefined) {
        problems.add(
          `${ref} is no media store, as it isn't from one of media.buckets.locations`,
        );
      }
    }

    const accountRefs = [
      ...new Set(
        buckets.flatMap(({ location }) =>
          location?.vendor === 'aws' && location.accountRef
            ? [location.accountRef]
            : [],
        ),
      ),
    ];
    const accounts = accountRefs.length
      ? (
          await catalog.getEntitiesByRefs(
            { entityRefs: accountRefs },
            { credentials },
          )
        ).items
      : [];
    const accountIds = new Map(
      accountRefs.map((ref, i) => [ref, accountIdOf(accounts[i])]),
    );
    const toTarget = (location: BucketLocation): MediaBucketTarget => {
      const { vendor, bucket, region, accountRef } = location;
      if (vendor !== 'aws') {
        return { vendor, bucket };
      }
      const accountId = accountRef && accountIds.get(accountRef);
      if (!accountId) {
        throw new InputError(
          'spec.account: it needs an account with an accountId',
        );
      }
      return { vendor, bucket, accountId, ...(region && { region }) };
    };

    for (const { ref, entity, location, problem } of buckets) {
      // What is wrong only matters once an asset uses it.
      stores.set(ref, async () => {
        try {
          if (!location) {
            throw problem;
          }
          return await this.open(ref, toTarget(location), {
            isPublic:
              entity.spec?.publicAccess === true || this.isOpen(location),
          });
        } catch (error) {
          throw error instanceof InputError
            ? new InputError(`${ref} can't be used. ${error.message}`)
            : error;
        }
      });
    }

    const named = buckets.flatMap(({ ref, entity }) => {
      if (entity.spec?.media === undefined) {
        return [];
      }
      try {
        return [{ ref, ...readBucketEntity(entity, this.isOpen) }];
      } catch (error) {
        problems.add(`${ref} is no media store. ${messageOf(error)}`);
        return [];
      }
    });
    for (const { ref, store, location, path } of named) {
      try {
        // Never a guess, as the files would be those of another bucket.
        if (taken.includes(store)) {
          throw new InputError(`media.stores has a store ${store} already`);
        }
        if (named.filter(entry => entry.store === store).length > 1) {
          throw new InputError(`Another bucket is store ${store} too`);
        }
        const target = { ...toTarget(location), ...(path && { path }) };
        stores.set(store, () => this.open(store, target));
      } catch (error) {
        problems.add(`${ref} is no media store. ${messageOf(error)}`);
      }
    }
    this.filesystems = filesystems.sort();
    const names = namesOf(stores).sort().join(', ');
    const before = this.stores ? namesOf(this.stores).sort().join(', ') : '';
    if (names !== before) {
      logger?.info(`Media stores from the catalog: ${names || 'none'}`);
    }
    return stores;
  }

  private async open(
    store: string,
    target: MediaBucketTarget,
    { isPublic = false } = {},
  ) {
    const id = JSON.stringify([store, target, isPublic]);
    // The same one each time, as it has the lock for writes.
    let opened = this.opened.get(id);
    if (!opened) {
      opened = await openMediaBucket(this.options.storage, store, target, {
        isPublic,
      });
      opened = this.opened.get(id) ?? opened;
      this.opened.set(id, opened);
    }
    return opened;
  }
}

function accountIdOf(entity: Entity | undefined): string | undefined {
  const spec = entity && getCloudResourceSpec(entity);
  return spec?.success &&
    'accountId' in spec.data &&
    typeof spec.data.accountId === 'string'
    ? spec.data.accountId
    : undefined;
}

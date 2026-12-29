import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError, ServiceUnavailableError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';
import { StorageService } from '@beverts312/backstage-plugin-storage-node';
import {
  BucketStoreEntry,
  createOpenBucketCheck,
  isFrom,
  readBucketEntity,
  readBucketLocations,
} from './bucketEntities';
import { openMediaBucket } from './openMediaBucket';
import { MediaBucketScans, MediaBucketTarget, MediaStore } from './types';

/** How soon a change in the catalog counts. */
const FRESH_MS = 15_000;
/** How long to wait after the catalog didn't answer. */
const RETRY_MS = 5_000;

interface Snapshot extends MediaBucketScans {
  stores: Map<string, { id: string; open: () => Promise<MediaStore> }>;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The stores that buckets in the catalog describe with `spec.media`. */
export class BucketStores {
  private readonly locations: string[];
  private readonly isOpen: ReturnType<typeof createOpenBucketCheck>;
  private snapshot?: Snapshot;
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

  /** Whether any bucket can be a store. If not, the catalog is never asked. */
  get isOn(): boolean {
    return this.locations.length > 0;
  }

  async find(store: string): Promise<MediaStore | undefined> {
    return (await this.get()).stores.get(store)?.open();
  }

  async list(): Promise<string[]> {
    return [...(await this.get()).stores.keys()];
  }

  async listScans(): Promise<MediaBucketScans> {
    const { scans, isComplete } = await this.get();
    return { scans, isComplete };
  }

  /** What the catalog says, or what it last said if it can't be reached. */
  private async get(): Promise<Snapshot> {
    if (!this.isOn) {
      return { stores: new Map(), scans: [], isComplete: true };
    }
    if (Date.now() >= this.nextAt) {
      this.loading ??= this.load().finally(() => {
        this.loading = undefined;
      });
      await this.loading;
    }
    if (!this.snapshot) {
      throw new ServiceUnavailableError(
        `The catalog can't say which buckets are media stores: ${messageOf(
          this.lastError,
        )}`,
      );
    }
    return this.snapshot;
  }

  private async load() {
    const problems = new Set<string>();
    try {
      this.snapshot = await this.read(problems);
      this.nextAt = Date.now() + FRESH_MS;
    } catch (error) {
      this.lastError = error;
      this.nextAt = Date.now() + RETRY_MS;
      // When Backstage starts, the catalog isn't there yet.
      if (this.snapshot) {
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

  private async read(problems: Set<string>): Promise<Snapshot> {
    const { auth, catalog, taken, logger } = this.options;
    const credentials = await auth.getOwnServiceCredentials();
    const { items } = await catalog.getEntities(
      {
        filter: { kind: 'Resource', 'spec.type': 'bucket' },
        fields: ['kind', 'metadata', 'spec'],
      },
      { credentials },
    );
    let isComplete = true;
    const entries: Array<BucketStoreEntry & { ref: string }> = [];
    for (const entity of items.filter(e => e.spec?.media !== undefined)) {
      const ref = stringifyEntityRef(entity);
      if (!isFrom(this.locations, entity)) {
        problems.add(
          `${ref} is no media store, as it isn't from one of media.buckets.locations`,
        );
        continue;
      }
      try {
        entries.push({ ref, ...readBucketEntity(entity, this.isOpen) });
      } catch (error) {
        isComplete = false;
        problems.add(`${ref} is no media store. ${messageOf(error)}`);
      }
    }

    const accountRefs = [
      ...new Set(
        entries.flatMap(({ location: { vendor, accountRef } }) =>
          vendor === 'aws' && accountRef ? [accountRef] : [],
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

    const stores: Snapshot['stores'] = new Map();
    const scans: MediaBucketScans['scans'] = [];
    for (const { ref, store, location, path, scan } of entries) {
      try {
        // Never a guess, as the files would be those of another bucket.
        if (taken.includes(store)) {
          throw new InputError(`media.stores has a store ${store} already`);
        }
        if (entries.filter(entry => entry.store === store).length > 1) {
          throw new InputError(`Another bucket is store ${store} too`);
        }
        const { vendor, bucket, region, accountRef } = location;
        const accountId = accountRef && accountIds.get(accountRef);
        if (vendor === 'aws' && !accountId) {
          throw new InputError(
            'spec.account: it needs an account with an accountId',
          );
        }
        const target: MediaBucketTarget = {
          vendor,
          bucket,
          ...(path && { path }),
          ...(vendor === 'aws' && { accountId, ...(region && { region }) }),
        };
        const id = JSON.stringify([store, target]);
        stores.set(store, { id, open: () => this.open(id, store, target) });
        if (scan) {
          scans.push({ entityRef: ref, storeId: id, config: scan });
        }
      } catch (error) {
        isComplete = false;
        problems.add(`${ref} is no media store. ${messageOf(error)}`);
      }
    }
    const names = [...stores.keys()].sort().join(', ');
    const before = this.snapshot && [...this.snapshot.stores.keys()].sort();
    if (names !== (before?.join(', ') ?? '')) {
      logger?.info(`Media stores from the catalog: ${names || 'none'}`);
    }
    return { stores, scans, isComplete };
  }

  private async open(id: string, store: string, target: MediaBucketTarget) {
    // The same one each time, as it has the lock for writes.
    let opened = this.opened.get(id);
    if (!opened) {
      opened = await openMediaBucket(this.options.storage, store, target);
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

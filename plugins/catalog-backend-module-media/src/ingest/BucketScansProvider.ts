import {
  SchedulerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { Config, ConfigReader } from '@backstage/config';
import { EventsService } from '@backstage/plugin-events-node';
import {
  DeferredEntity,
  EntityProvider,
  EntityProviderConnection,
  EntityProviderMutation,
} from '@backstage/plugin-catalog-node';
import {
  MEDIA_YAML_CHANGED_TOPIC,
  MediaBucketScan,
  MediaYamlChangedEvent,
} from '@beverts312/backstage-plugin-media-node';
import { readIngestConfigs } from './config';
import { MediaIngestProvider } from './MediaIngestProvider';
import { prepareScan, ScanDeps } from './prepareScan';

/** One scan that runs. */
interface Running {
  /** What it was started with. */
  version: string;
  provider: MediaIngestProvider;
  stop: AbortController;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const refOf = ({ entity }: DeferredEntity) => stringifyEntityRef(entity);

/**
 * Runs the scans that buckets in the catalog ask for, and provides their assets. The
 * catalog takes no new providers while it runs, so this is one for all of them.
 */
export class BucketScansProvider implements EntityProvider {
  private connection?: EntityProviderConnection;
  private readonly running = new Map<string, Running>();
  /** The assets of each scan. */
  private assets = new Map<string, DeferredEntity[]>();
  /** The scans that have listed all of their assets. */
  private readonly listed = new Set<string>();
  /** The scans that there should be, or undefined if that isn't sure. */
  private wanted?: string[];
  /** Whether this process has replaced all entities at least once. */
  private hasReplaced = false;
  private last: Promise<unknown> = Promise.resolve();
  private reported = new Set<string>();
  private clashes = new Set<string>();

  constructor(
    private readonly options: ScanDeps & {
      config: Config;
      events: EventsService;
      scheduler: SchedulerService;
    },
  ) {}

  getProviderName() {
    return 'media-bucket-scans';
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    const { events, scheduler } = this.options;
    await events.subscribe({
      id: this.getProviderName(),
      topics: [MEDIA_YAML_CHANGED_TOPIC],
      onEvent: async ({ eventPayload }) => {
        const event = eventPayload as MediaYamlChangedEvent;
        this.running.get(event.scanId)?.provider.onYamlChanged(event);
      },
    });
    await scheduler.scheduleTask({
      id: `${this.getProviderName()}:refresh`,
      // The stores service asks the catalog less often.
      frequency: { seconds: 10 },
      timeout: { minutes: 5 },
      scope: 'local',
      fn: () => this.refresh(),
    });
  }

  /** Starts and stops scans, so that they are those in the catalog. */
  async refresh(): Promise<void> {
    const { logger, stores } = this.options;
    let found;
    let names;
    try {
      found = await stores.listScans();
      names = await stores.listStores();
    } catch (error) {
      // As when Backstage starts. The scans that run go on.
      logger.debug(`Could not look for scans of buckets: ${messageOf(error)}`);
      return;
    }

    const problems = new Set<string>();
    const accepted: MediaBucketScan[] = [];
    for (const scan of found.scans) {
      const { id } = scan.config;
      try {
        const ingest = this.read([...accepted, scan], names).at(-1)!;
        accepted.push(scan);
        const version = JSON.stringify([
          scan,
          // The YAML could be in another bucket now.
          ingest.writeTo?.type === 'store' &&
            (await stores.store(ingest.writeTo.store)).target,
        ]);
        if (this.running.get(id)?.version !== version) {
          const parts = await prepareScan(ingest, this.options);
          this.stop(id);
          await this.start(id, version, scan.entityRef, parts);
        }
      } catch (error) {
        problems.add(
          `The media scan of ${scan.entityRef} doesn't run: ${messageOf(
            error,
          )}`,
        );
      }
    }
    for (const problem of problems) {
      if (!this.reported.has(problem)) {
        logger.error(problem);
      }
    }
    this.reported = problems;

    const ids = new Set(accepted.map(({ config }) => config.id));
    for (const id of [...this.running.keys()].filter(key => !ids.has(key))) {
      this.stop(id);
      logger.info(`Stopped media scan ${id}`);
    }
    // With a mistake somewhere, a scan that isn't there may not be gone.
    this.wanted = found.isComplete && !problems.size ? [...ids] : undefined;
    if (
      this.wanted &&
      (!this.hasReplaced || [...this.assets.keys()].some(id => !ids.has(id)))
    ) {
      await this.publish(assets => {
        for (const id of [...assets.keys()].filter(key => !ids.has(key))) {
          assets.delete(id);
          this.listed.delete(id);
        }
      });
    }
  }

  /** Checks a scan like those in the config, and together with them. */
  private read(scans: MediaBucketScan[], stores: string[]) {
    const { config } = this.options;
    const ours = config.getOptionalConfigArray('media.ingest') ?? [];
    return readIngestConfigs(
      new ConfigReader({
        media: {
          ingest: [
            ...ours.map(entry => entry.get()),
            ...scans.map(scan => scan.config),
          ],
        },
      }),
      stores,
      index =>
        index < ours.length ? `media.ingest[${index}]` : 'spec.media.scan',
    );
  }

  private stop(id: string) {
    this.running.get(id)?.stop.abort();
    this.running.delete(id);
  }

  private async start(
    id: string,
    version: string,
    entityRef: string,
    parts: Awaited<ReturnType<typeof prepareScan>>,
  ) {
    const { logger, scheduler } = this.options;
    const stop = new AbortController();
    const schedule = scheduler.createScheduledTaskRunner(parts.config.schedule);
    const taskRunner: SchedulerServiceTaskRunner = {
      run: task => schedule.run({ ...task, signal: stop.signal }),
    };
    const provider = new MediaIngestProvider({ ...parts, logger, taskRunner });
    this.running.set(id, { version, provider, stop });
    await provider.connect({
      applyMutation: async mutation => {
        if (!stop.signal.aborted) {
          await this.publish(assets => this.apply(assets, id, mutation));
        }
      },
      refresh: options => this.connection!.refresh(options),
    });
    logger.info(`Started media scan ${id} of ${entityRef}`);
  }

  private apply(
    assets: Map<string, DeferredEntity[]>,
    id: string,
    mutation: EntityProviderMutation,
  ) {
    if (mutation.type === 'full') {
      assets.set(id, [...mutation.entities]);
      this.listed.add(id);
      return;
    }
    // A scan only adds with this, as long as it can't read everything.
    const refs = new Set(mutation.added.map(refOf));
    const others = (assets.get(id) ?? []).filter(d => !refs.has(refOf(d)));
    assets.set(id, [...others, ...mutation.added]);
  }

  /**
   * Changes what the scans found, and then the catalog. What was there before this
   * process can only be removed once all scans have listed their assets.
   */
  private publish(
    change: (assets: Map<string, DeferredEntity[]>) => void,
  ): Promise<void> {
    const next = this.last.then(async () => {
      const before = this.merge(this.assets);
      const assets = new Map(this.assets);
      change(assets);
      const clashes = new Set<string>();
      const after = this.merge(assets, clashes);
      if (this.wanted?.every(id => this.listed.has(id))) {
        await this.connection!.applyMutation({
          type: 'full',
          entities: [...after.values()],
        });
        this.hasReplaced = true;
      } else {
        await this.connection!.applyMutation({
          type: 'delta',
          added: [...after.values()],
          removed: [...before]
            .filter(([ref]) => !after.has(ref))
            .map(([, deferred]) => deferred),
        });
      }
      this.assets = assets;
      for (const clash of clashes) {
        if (!this.clashes.has(clash)) {
          this.options.logger.error(clash);
        }
      }
      this.clashes = clashes;
    });
    this.last = next.catch(() => {});
    return next;
  }

  /** All assets by ref. If two scans have the same one, the first keeps it. */
  private merge(assets: Map<string, DeferredEntity[]>, clashes?: Set<string>) {
    const merged = new Map<string, DeferredEntity>();
    for (const deferred of [...assets.values()].flat()) {
      const ref = refOf(deferred);
      const holder = merged.get(ref);
      if (!holder) {
        merged.set(ref, deferred);
      } else {
        clashes?.add(
          `${ref} of ${deferred.locationKey} is left out, as ${holder.locationKey} has it already. Give one of them another metadata.name`,
        );
      }
    }
    return merged;
  }
}

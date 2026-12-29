import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import {
  MediaFileInfo,
  MediaStore,
} from '@beverts312/backstage-plugin-media-node';
import { IngestConfig } from './config';
import { parseSidecar, toEntity } from './entities';
import { AssetGroup, groupFiles } from './grouping';

/** How many sidecars to read at the same time. */
const CONCURRENCY = 5;
/** Far more than an asset needs. A bigger sidecar is treated as broken. */
const MAX_SIDECAR_BYTES = 1024 * 1024;
/** How long a file in a folder has to stay the same before it counts as complete. */
const SETTLE_MS = 60_000;

/** A sidecar, as of one version of it. */
interface KnownSidecar {
  etag: string;
  content?: Record<string, unknown>;
  problem?: string;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Provides an asset for each group of media files in a store, with what the YAML
 * beside them says.
 */
export class MediaIngestProvider implements EntityProvider {
  private readonly config: IngestConfig;
  private readonly store: MediaStore;
  private readonly logger: LoggerService;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();

  private readonly sidecars = new Map<string, KnownSidecar>();
  /** When each file was first seen as it is now. */
  private seen = new Map<string, { etag: string; at: number }>();
  /** The last good version of each asset, by the key of its group. */
  private assets = new Map<string, Entity>();
  /** Which group has each entity ref. */
  private holders = new Map<string, string>();
  /** What the last scan said, so as not to repeat it. */
  private reported = new Set<string>();
  /** Whether this process has replaced all entities at least once. */
  private hasReplaced = false;

  constructor(options: {
    config: IngestConfig;
    store: MediaStore;
    logger: LoggerService;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.config = options.config;
    this.store = options.store;
    this.logger = options.logger.child({ target: this.getProviderName() });
    this.taskRunner = options.taskRunner;
  }

  getProviderName() {
    return `media-ingest:${this.config.id}`;
  }

  async connect(connection: EntityProviderConnection) {
    this.connection = connection;
    // The schedule may not be due for a while after a restart.
    this.sync().catch(error =>
      this.logger.error(`Could not scan: ${messageOf(error)}`),
    );
    await this.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: signal => this.sync(signal),
    });
  }

  /**
   * Makes the catalog match the store. If the store or a sidecar can't be read, this
   * throws and all assets stay as they are.
   */
  sync(signal?: AbortSignal): Promise<void> {
    // One at a time, so an older scan never replaces a newer one.
    const next = this.last.then(() => this.syncNow(signal));
    this.last = next.catch(() => {});
    return next;
  }

  private async syncNow(signal?: AbortSignal) {
    const { store, path, layout } = this.config;
    const started = Date.now();
    const infos = await this.list(signal);
    const waiting = this.findWaiting(infos);
    const groups = groupFiles(infos, { layout, root: path, store });
    const read = await this.readSidecars(groups, signal);

    const problems = new Map<string, string>();
    const unsure: string[] = [];
    const assets = new Map<string, Entity>();
    for (const group of groups) {
      const known = this.assets.get(group.key);
      const keep = () => {
        if (known) {
          assets.set(group.key, known);
        } else {
          unsure.push(group.key);
        }
      };
      const files = [...group.found, ...(group.sidecar ? [group.sidecar] : [])];
      if (files.some(file => waiting.has(file.path))) {
        keep();
        continue;
      }
      const sidecar = group.sidecar && this.sidecars.get(group.sidecar.path);
      if (!sidecar && !group.type) {
        continue; // Such as a folder with only a picture for its icon.
      }
      try {
        if (sidecar?.problem) {
          throw new Error(sidecar.problem);
        }
        assets.set(group.key, toEntity(group, sidecar?.content, this.config));
      } catch (error) {
        // Never without its YAML, which may say that only some people can see it.
        problems.set(
          group.key,
          `${group.sidecar?.path ?? group.key} is broken${
            known ? ', so its last good version is used' : ''
          }: ${messageOf(error)}`,
        );
        keep();
      }
    }

    // More likely a wrong path or a store that was reset than one that was emptied,
    // and using it would remove every asset.
    if (!assets.size && !unsure.length) {
      this.logger.warn(
        `Found no media in store ${store}${
          path && ` in ${path}`
        }, so any assets are kept`,
      );
      return;
    }

    const holders = this.settleClashes(groups, assets, problems);
    const supplied = [...holders.values()].map(key => assets.get(key)!);
    const locationKey = this.getProviderName();
    const deferred = supplied.map(entity => ({ entity, locationKey }));
    signal?.throwIfAborted();
    // From before this process, the catalog may have assets that can't be read now.
    // Which ones isn't known, so nothing can be removed. Once all have been replaced,
    // one without a good version was never there.
    const canRemove = this.hasReplaced || !unsure.length;
    if (canRemove) {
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
    this.assets = assets;
    this.holders = holders;
    this.report(problems);
    this.logger.info(
      `Scanned store ${store}${path && ` in ${path}`}: ${infos.length} files, ${
        supplied.length
      } assets, ${read} YAML files read, ${problems.size} problems, ${
        waiting.size
      } files not complete yet, in ${Date.now() - started} ms${
        canRemove ? '' : '. No asset is removed until all of them can be read'
      }`,
    );
  }

  private async list(signal?: AbortSignal): Promise<MediaFileInfo[]> {
    const { path } = this.config;
    const files: MediaFileInfo[] = [];
    let pageToken: string | undefined;
    do {
      signal?.throwIfAborted();
      const page = await this.store.list({
        recursive: true,
        ...(path && { folder: path }),
        ...(pageToken && { pageToken }),
      });
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  /**
   * The files that may still be being copied. Buckets only show complete files, but
   * some tools put an empty one there first. In a folder, a file has to stay the same for a while. By its own time that is known at
   * once, unless the clock of a NAS is ahead.
   */
  private findWaiting(infos: MediaFileInfo[]): Set<string> {
    const now = Date.now();
    const seen: typeof this.seen = new Map();
    const waiting = new Set<string>();
    for (const { path, etag, size, updated } of infos) {
      const before = this.seen.get(path);
      const at = before?.etag === etag ? before.at : now;
      seen.set(path, { etag, at });
      const age = now - Math.min(at, updated.getTime());
      if ((this.store.type === 'file' || size === 0) && age < SETTLE_MS) {
        waiting.add(path);
      }
    }
    this.seen = seen;
    return waiting;
  }

  /**
   * Reads the sidecars that changed since the last scan, and gives how many it read.
   * What was read is remembered even if another one fails.
   */
  private async readSidecars(
    groups: AssetGroup[],
    signal?: AbortSignal,
  ): Promise<number> {
    const current = groups.flatMap(({ sidecar }) => sidecar ?? []);
    const paths = new Set(current.map(({ path }) => path));
    for (const path of this.sidecars.keys()) {
      if (!paths.has(path)) {
        this.sidecars.delete(path);
      }
    }
    const changed = current.filter(
      ({ path, etag }) => this.sidecars.get(path)?.etag !== etag,
    );
    const count = changed.length;
    let failure: { error: unknown } | undefined;
    const worker = async () => {
      while (changed.length && !failure) {
        const { path, etag } = changed.shift()!;
        try {
          signal?.throwIfAborted();
          this.sidecars.set(path, { etag, ...(await this.readSidecar(path)) });
        } catch (error) {
          failure ??= { error };
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (failure) {
      throw failure.error;
    }
    return count;
  }

  private async readSidecar(
    path: string,
  ): Promise<Pick<KnownSidecar, 'content' | 'problem'>> {
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of await this.store.read(path)) {
        chunks.push(chunk);
        size += chunk.length;
        if (size > MAX_SIDECAR_BYTES) {
          return { problem: `It is over ${MAX_SIDECAR_BYTES} bytes` };
        }
      }
    } catch (error) {
      if ((error as Error).name === 'NotFoundError') {
        return { problem: 'It was removed during the scan' };
      }
      throw error;
    }
    try {
      return { content: parseSidecar(Buffer.concat(chunks)) };
    } catch (error) {
      return { problem: messageOf(error) };
    }
  }

  /**
   * Decides which group gets each entity ref, and gives the keys by ref. The one that
   * has it already keeps it, so that a new file can't take the place of an asset.
   * After a restart that is the one with the oldest file.
   */
  private settleClashes(
    groups: AssetGroup[],
    assets: Map<string, Entity>,
    problems: Map<string, string>,
  ): Map<string, string> {
    const byRef = new Map<string, AssetGroup[]>();
    for (const group of groups) {
      const entity = assets.get(group.key);
      if (entity) {
        const ref = stringifyEntityRef(entity);
        byRef.set(ref, [...(byRef.get(ref) ?? []), group]);
      }
    }
    const age = ({ found, sidecar }: AssetGroup) =>
      Math.min(
        ...[...found, ...(sidecar ? [sidecar] : [])].map(f =>
          f.updated.getTime(),
        ),
      );
    const holders = new Map<string, string>();
    for (const [ref, claims] of byRef) {
      const holder =
        claims.find(({ key }) => key === this.holders.get(ref)) ??
        claims.reduce((a, b) => (age(b) < age(a) ? b : a));
      holders.set(ref, holder.key);
      for (const { key } of claims.filter(group => group !== holder)) {
        problems.set(
          key,
          `${key} is left out, as ${holder.key} already is ${ref}. Give one of them another metadata.name`,
        );
      }
    }
    return holders;
  }

  private report(problems: Map<string, string>) {
    for (const problem of problems.values()) {
      if (!this.reported.has(problem)) {
        this.logger.error(problem);
      }
    }
    this.reported = new Set(problems.values());
  }
}

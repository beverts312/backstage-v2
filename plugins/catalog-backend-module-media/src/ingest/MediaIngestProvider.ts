import {
  LoggerService,
  SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { EventsService } from '@backstage/plugin-events-node';
import {
  EntityProvider,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import {
  MEDIA_YAML_CHANGED_TOPIC,
  MediaFileInfo,
  MediaStore,
  MediaYamlChangedEvent,
} from '@beverts312/backstage-plugin-media-node';
import { isDeepStrictEqual } from 'util';
import { IngestConfig } from './config';
import { Fields, getScan, parseSidecar, toEntity } from './entities';
import { GitAsset, GitWriter } from './GitWriter';
import { AssetGroup, groupFiles } from './grouping';
import { inParallel } from './inParallel';
import { newContent, relativeKey, toText, updateContent } from './managed';
import { DeriveAsset, ScanDeriver } from './ScanDeriver';

/** Far more than an asset needs. A bigger sidecar is treated as broken. */
const MAX_SIDECAR_BYTES = 1024 * 1024;
/** How long a file in a folder has to stay the same before it counts as complete. */
const SETTLE_MS = 60_000;

/** A sidecar, as of one version of it. */
interface KnownSidecar {
  etag: string;
  text?: string;
  content?: Fields;
  problem?: string;
}

/** YAML to write once the asset is in the catalog. */
interface Write {
  store: MediaStore;
  path: string;
  content: Fields;
  /** What is there now. */
  existing?: KnownSidecar;
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const sidecarKey = (store: MediaStore, path: string) => `${store.name}:${path}`;

/**
 * Provides an asset for each group of media files in a store, with what the YAML
 * beside them says.
 */
export class MediaIngestProvider implements EntityProvider {
  private readonly config: IngestConfig;
  private readonly store: MediaStore;
  /** Where the YAML goes, for `writeTo.type: store`. */
  private readonly yamlStore?: MediaStore;
  private readonly git?: GitWriter;
  private readonly deriver?: ScanDeriver;
  private readonly events?: EventsService;
  private readonly logger: LoggerService;
  private readonly taskRunner: SchedulerServiceTaskRunner;
  private connection?: EntityProviderConnection;
  private last: Promise<void> = Promise.resolve();

  private readonly sidecars = new Map<string, KnownSidecar>();
  /** When each file was first seen as it is now. */
  private seen = new Map<string, { etag: string; at: number }>();
  /** YAML that Backstage has written, so there is no need to wait. */
  private readonly complete = new Map<string, { etag: string; at: number }>();
  /** The last good version of each asset, by the key of its group. */
  private assets = new Map<string, Entity>();
  /** Which group has each entity ref. */
  private holders = new Map<string, string>();
  /** What the last scan said, so as not to repeat it. */
  private reported = new Set<string>();
  /** Whether this process has replaced all entities at least once. */
  private hasReplaced = false;
  /** Whether there was any YAML in the store for it. */
  private hadYaml = false;

  constructor(options: {
    config: IngestConfig;
    store: MediaStore;
    yamlStore?: MediaStore;
    git?: GitWriter;
    deriver?: ScanDeriver;
    events?: EventsService;
    logger: LoggerService;
    taskRunner: SchedulerServiceTaskRunner;
  }) {
    this.config = options.config;
    this.store = options.store;
    this.yamlStore = options.yamlStore;
    this.git = options.git;
    this.deriver = options.deriver;
    this.events = options.events;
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
    await this.events?.subscribe({
      id: this.getProviderName(),
      topics: [MEDIA_YAML_CHANGED_TOPIC],
      onEvent: async ({ eventPayload }) =>
        this.onYamlChanged(eventPayload as MediaYamlChangedEvent),
    });
    await this.taskRunner.run({
      id: `${this.getProviderName()}:sync`,
      fn: signal => this.sync(signal),
    });
  }

  /** Scans again if Backstage changed the YAML of one of its assets. */
  onYamlChanged({ scanId, store, path, etag }: MediaYamlChangedEvent) {
    if (scanId === this.config.id) {
      this.complete.set(`${store}:${path}`, { etag, at: Date.now() });
      // Not awaited, as whoever wrote it doesn't need to wait for a scan.
      this.sync().catch(error =>
        this.logger.error(`Could not scan: ${messageOf(error)}`),
      );
    }
  }

  /**
   * Makes the catalog match the store. If the store or a sidecar can't be read, this
   * throws and all assets stay as they are.
   */
  sync(signal?: AbortSignal): Promise<void> {
    // One at a time, so an older scan never replaces a newer one.
    const next = this.last.then(async () => {
      // Once more if it learned something about files that it had seen already.
      if (await this.syncNow(signal)) {
        await this.syncNow(signal);
      }
    });
    this.last = next.catch(() => {});
    return next;
  }

  /** Gives whether another scan now would know more. */
  private async syncNow(signal?: AbortSignal): Promise<boolean> {
    const { store, path, layout } = this.config;
    const started = Date.now();
    const infos = await this.list(this.store, path, signal);
    const yaml = await this.listYaml(signal);
    const waiting = this.findWaiting(infos, yaml, started);
    const sizes = new Map(infos.map(info => [info.path, info.size]));
    const groups = groupFiles(infos, { layout, root: path, store });
    this.deriver?.addDetails(groups);
    const read = await this.readSidecars(groups, yaml, signal);
    const isWaiting = (group: AssetGroup) => {
      const target = yaml.get(this.yamlPath(group));
      return (
        [...group.found, ...(group.sidecar ? [group.sidecar] : [])].some(file =>
          waiting.has(file),
        ) ||
        (target !== undefined && waiting.has(target))
      );
    };
    if (this.git) {
      return this.syncGit(groups, infos, isWaiting, sizes, signal);
    }

    const problems = new Map<string, string>();
    const unsure: string[] = [];
    const assets = new Map<string, Entity>();
    const writes = new Map<string, Write>();
    /** With YAML of someone else that lists its files, so a new one wouldn't be used. */
    const fixed = new Set<string>();
    for (const group of groups) {
      const known = this.assets.get(group.key);
      const keep = () => {
        if (known) {
          assets.set(group.key, known);
        } else {
          unsure.push(group.key);
        }
      };
      if (isWaiting(group)) {
        keep();
        continue;
      }
      const target = yaml.get(this.yamlPath(group));
      const source = target ?? group.sidecar;
      const sidecar =
        source &&
        this.sidecars.get(
          sidecarKey(target ? this.yamlStore! : this.store, source.path),
        );
      if (!sidecar && !group.type) {
        continue; // Such as a folder with only a picture for its icon.
      }
      try {
        if (sidecar?.problem) {
          throw new Error(sidecar.problem);
        }
        const plan = this.plan(group, target, sidecar, sizes);
        if (!plan) {
          problems.set(
            group.key,
            `${
              source!.path
            } is left out, as its files are gone. Delete it if they don't come back`,
          );
          continue;
        }
        assets.set(
          group.key,
          toEntity(group, plan.content, this.config, {
            yamlPath: plan.write?.path ?? source?.path,
          }),
        );
        if (
          (plan.content?.spec as Fields | undefined)?.files &&
          !getScan(plan.content)
        ) {
          fixed.add(group.key);
        }
        if (plan.write) {
          writes.set(group.key, plan.write);
        }
      } catch (error) {
        // Never without its YAML, which may say that only some people can see it.
        problems.set(
          group.key,
          `${source?.path ?? group.key} is broken${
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
      return false;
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
    // The catalog comes first, as writing can take long the first time. An asset that is
    // left out because of its name isn't written, as that would settle the name.
    const written = await this.write(
      [...holders.values()],
      writes,
      problems,
      signal,
    );
    const held = new Set(holders.values());
    const hasNews = await this.derive(
      groups
        .filter(
          group =>
            held.has(group.key) &&
            !isWaiting(group) &&
            !problems.has(group.key) &&
            !fixed.has(group.key),
        )
        .map(({ key }) => ({
          key,
          spec: assets.get(key)!.spec as unknown as DeriveAsset['spec'],
        })),
      infos,
      problems,
      signal,
    );
    this.report(problems);
    this.logger.info(
      `Scanned store ${store}${path && ` in ${path}`}: ${infos.length} files, ${
        supplied.length
      } assets, ${read} YAML files read, ${written} written, ${
        problems.size
      } problems, ${waiting.size} files not complete yet, in ${
        Date.now() - started
      } ms${
        canRemove ? '' : '. No asset is removed until all of them can be read'
      }`,
    );
    return hasNews;
  }

  private async derive(
    assets: DeriveAsset[],
    infos: MediaFileInfo[],
    problems: Map<string, string>,
    signal?: AbortSignal,
  ): Promise<boolean> {
    return (await this.deriver?.run(assets, infos, problems, signal)) ?? false;
  }

  /** Where the YAML of a group goes. */
  private yamlPath(group: AssetGroup): string {
    const { writeTo, layout } = this.config;
    return writeTo?.type === 'store'
      ? `${writeTo.path}/${relativeKey(group, this.config)}.asset.yaml`
      : `${group.key}${layout === 'flat' ? '.' : '/'}asset.yaml`;
  }

  /**
   * What the YAML of an asset says with its files up to date, and what to write for that.
   * Undefined if it has no files left.
   */
  private plan(
    group: AssetGroup,
    target: MediaFileInfo | undefined,
    sidecar: KnownSidecar | undefined,
    sizes: Map<string, number>,
  ): { content?: Fields; write?: Write } | undefined {
    const { writeTo } = this.config;
    const content = sidecar?.content;
    const store = this.yamlStore ?? this.store;
    const path = this.yamlPath(group);
    if (!writeTo) {
      return { content };
    }
    const existing = writeTo.type === 'sidecar' ? group.sidecar : target;
    if (!existing) {
      const created = newContent(group, content, this.config);
      return { content: created, write: { store, path, content: created } };
    }
    if (!getScan(content)) {
      return { content }; // Someone else's.
    }
    const updated = updateContent(content!, group, this.config, sizes);
    return (
      updated && {
        content: updated,
        ...(!isDeepStrictEqual(updated, content) && {
          write: {
            store,
            path: existing.path,
            content: updated,
            existing: sidecar,
          },
        }),
      }
    );
  }

  /** Gives how many it wrote. If one can't be written, its asset is still supplied. */
  private async write(
    keys: string[],
    writes: Map<string, Write>,
    problems: Map<string, string>,
    signal?: AbortSignal,
  ): Promise<number> {
    let written = 0;
    await inParallel(
      keys.filter(key => writes.has(key)),
      async key => {
        signal?.throwIfAborted();
        const { store, path, content, existing } = writes.get(key)!;
        try {
          const { etag } = await store.put(
            path,
            Buffer.from(toText(content, existing?.text)),
            {
              contentType: 'application/yaml',
              ifMatch: existing?.etag ?? null,
            },
          );
          // It is read again, as someone else may have changed it right after.
          this.complete.set(sidecarKey(store, path), { etag, at: Date.now() });
          written++;
        } catch (error) {
          if ((error as Error).name === 'ConflictError') {
            this.logger.info(`${path} has just changed, so it is left for now`);
          } else {
            problems.set(
              `write ${key}`,
              `Could not write ${path}: ${messageOf(error)}`,
            );
          }
        }
      },
    );
    return written;
  }

  /** Commits the YAML. The catalog reads it from the repo, so none comes from here. */
  private async syncGit(
    groups: AssetGroup[],
    infos: MediaFileInfo[],
    isWaiting: (group: AssetGroup) => boolean,
    sizes: Map<string, number>,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const { store, path } = this.config;
    if (!groups.length) {
      this.logger.warn(
        `Found no media in store ${store}${
          path && ` in ${path}`
        }, so the repo is left as it is`,
      );
      return false;
    }
    const assets = groups
      .filter(group => !isWaiting(group))
      .map((group): GitAsset => {
        const sidecar =
          group.sidecar &&
          this.sidecars.get(sidecarKey(this.store, group.sidecar.path));
        return { group, sidecar: sidecar?.content, problem: sidecar?.problem };
      });
    const problems = await this.git!.write(
      assets,
      groups.filter(isWaiting),
      sizes,
      signal,
    );
    // Those from before `writeTo` was set would be in the way of those in the repo.
    await this.connection!.applyMutation({ type: 'full', entities: [] });
    const hasNews = await this.derive(
      assets.flatMap(({ group: { key, type, files } }) =>
        type && !problems.has(key) ? [{ key, spec: { type, files } }] : [],
      ),
      infos,
      problems,
      signal,
    );
    this.report(problems);
    this.logger.info(
      `Scanned store ${store}${path && ` in ${path}`}: ${
        assets.length
      } assets for the repo, ${problems.size} problems`,
    );
    return hasNews;
  }

  /** The YAML in the store for it, by path. */
  private async listYaml(
    signal?: AbortSignal,
  ): Promise<Map<string, MediaFileInfo>> {
    const { writeTo } = this.config;
    if (writeTo?.type !== 'store') {
      return new Map();
    }
    const infos = await this.list(this.yamlStore!, writeTo.path, signal);
    // It may say who can see what, so going on without it could show assets to everyone.
    if (!infos.length && this.hadYaml) {
      throw new Error(
        `The YAML in store ${writeTo.store} in ${writeTo.path} is gone`,
      );
    }
    this.hadYaml = infos.length > 0;
    return new Map(infos.map(info => [info.path, info]));
  }

  private async list(
    store: MediaStore,
    path: string,
    signal?: AbortSignal,
  ): Promise<MediaFileInfo[]> {
    const files: MediaFileInfo[] = [];
    let pageToken: string | undefined;
    do {
      signal?.throwIfAborted();
      const page = await store.list({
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
   * some tools put an empty one there first. In a folder, a file has to stay the same for
   * a while. By its own time that is known at once, unless the clock of a NAS is ahead.
   */
  private findWaiting(
    infos: MediaFileInfo[],
    yaml: Map<string, MediaFileInfo>,
    /** When this scan started to list them. */
    started: number,
  ): Set<MediaFileInfo> {
    const now = Date.now();
    const seen: typeof this.seen = new Map();
    const waiting = new Set<MediaFileInfo>();
    const check = (store: MediaStore, info: MediaFileInfo) => {
      const { path, etag, size, updated } = info;
      const key = sidecarKey(store, path);
      const before = this.seen.get(key);
      const at = before?.etag === etag ? before.at : now;
      seen.set(key, { etag, at });
      const age = now - Math.min(at, updated.getTime());
      const isComplete = this.complete.get(key)?.etag === etag;
      if (
        (store.type === 'file' || size === 0) &&
        age < SETTLE_MS &&
        !isComplete
      ) {
        waiting.add(info);
      }
    };
    infos.forEach(info => check(this.store, info));
    [...yaml.values()].forEach(info => check(this.yamlStore!, info));
    this.seen = seen;
    for (const [key, { etag, at }] of this.complete) {
      // The list may be from before it was written.
      if (at < started && seen.get(key)?.etag !== etag) {
        this.complete.delete(key);
      }
    }
    return waiting;
  }

  /**
   * Reads the YAML that changed since the last scan, and gives how many files it read.
   * What was read is remembered even if another one fails.
   */
  private async readSidecars(
    groups: AssetGroup[],
    yaml: Map<string, MediaFileInfo>,
    signal?: AbortSignal,
  ): Promise<number> {
    const current = groups.flatMap(group => {
      const target = yaml.get(this.yamlPath(group));
      const info = target ?? group.sidecar;
      return info
        ? [{ info, store: target ? this.yamlStore! : this.store }]
        : [];
    });
    const keys = new Set(
      current.map(({ store, info }) => sidecarKey(store, info.path)),
    );
    for (const key of this.sidecars.keys()) {
      if (!keys.has(key)) {
        this.sidecars.delete(key);
      }
    }
    const changed = current.filter(
      ({ store, info }) =>
        this.sidecars.get(sidecarKey(store, info.path))?.etag !== info.etag,
    );
    await inParallel(changed, async ({ store, info: { path, etag } }) => {
      signal?.throwIfAborted();
      this.sidecars.set(sidecarKey(store, path), {
        etag,
        ...(await this.readSidecar(store, path)),
      });
    });
    return changed.length;
  }

  private async readSidecar(
    store: MediaStore,
    path: string,
  ): Promise<Omit<KnownSidecar, 'etag'>> {
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of await store.read(path)) {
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
      const data = Buffer.concat(chunks);
      return { text: data.toString('utf8'), content: parseSidecar(data) };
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

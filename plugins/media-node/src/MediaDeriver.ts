import { ANNOTATION_ORIGIN_LOCATION, Entity } from '@backstage/catalog-model';
import { Config, ConfigReader } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  MediaAssetSpec,
  MediaAssetType,
  MediaFile,
} from '@beverts312/backstage-plugin-media-common';
import {
  TemporalClientService,
  readTemporalConfig,
} from '@beverts312/backstage-plugin-temporal-node';
import { createHash } from 'crypto';
import { readMediaFileName } from './fileNames';
import { MediaBucketTarget, MediaStoresService } from './types';

/**
 * On YAML that a scan wrote, and says which files it is about, as
 * `<id of the scan>/<folder or name>`. A scan only changes YAML that has this.
 *
 * @public
 */
export const ANNOTATION_MEDIA_SCAN = 'media.beverts312.io/scan';

/** The type of the workflow that makes thumbnails and proxies. @public */
export const DERIVE_MEDIA_WORKFLOW = 'deriveMediaWorkflow';

/** How long to wait for Temporal. */
const DEADLINE_MS = 10_000;

/** What {@link DERIVE_MEDIA_WORKFLOW} gets. @public */
export interface DeriveMediaInput {
  type: MediaAssetType;
  store: string;
  /** Where that store is, if it is a bucket in the catalog. */
  target?: MediaBucketTarget;
  /** The file to make them from, as of one version. */
  source: { path: string; etag: string };
  /** Where to put a JPEG. Without it, none is made. */
  thumbnail?: string;
  /** Where to put an MP4 or M4A. Without it, none is made. */
  proxy?: string;
}

/** What it found out about the source. @public */
export interface DeriveMediaResult {
  /** In seconds. */
  duration?: number;
  /** In pixels, as it is shown. */
  width?: number;
  height?: number;
  codec?: string;
}

/** What can be made for an asset. @public */
export interface MediaDerivePlan {
  type: MediaAssetType;
  store: string;
  source: MediaFile;
  /** Where to put the thumbnail, if it is missing and switched on. */
  thumbnail?: string;
  /** Where to put the proxy, if it is missing and switched on. */
  proxy?: string;
}

/** @public */
export interface MediaDeriveStatus {
  state: 'none' | 'running' | 'done' | 'failed';
  /** Whether that was for this version of the source, and for all of the plan. */
  isCurrent: boolean;
  /** For `done`. */
  result?: DeriveMediaResult;
  /** For `failed`: why, in words that users may see. */
  reason?: string;
}

interface Scan {
  store: string;
  path: string;
  layout: string;
  thumbnail: boolean;
  proxy: boolean;
}

const hash = (...parts: string[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);

const isNamed = (error: unknown, name: string) =>
  (error as Error | undefined)?.name === name;

/** The ID of the scan that an asset comes from, if it does. @public */
export function getMediaScanId(entity: Entity): string | undefined {
  const { annotations = {} } = entity.metadata;
  const [, id] =
    annotations[ANNOTATION_MEDIA_SCAN]?.match(/^([a-z0-9-]+)\//) ??
    annotations[ANNOTATION_ORIGIN_LOCATION]?.match(
      /^media-ingest:([a-z0-9-]+)\//,
    ) ??
    [];
  return id;
}

/** What to make for one scan. Undefined if that is nothing. */
function readScan(scan: Config, at: string): Scan | undefined {
  const derive = scan.getOptionalConfig('derive');
  if (!derive) {
    return undefined;
  }
  const unknown = derive
    .keys()
    .find(key => key !== 'thumbnail' && key !== 'proxy');
  if (unknown) {
    throw new InputError(
      `Invalid config at ${at}.derive: '${unknown}' is not one of thumbnail, proxy`,
    );
  }
  const thumbnail = derive.getOptionalBoolean('thumbnail') ?? false;
  const proxy = derive.getOptionalBoolean('proxy') ?? false;
  return thumbnail || proxy
    ? {
        store: scan.getString('store'),
        path: (scan.getOptionalString('path') ?? '').replace(/^\/|\/$/g, ''),
        layout: scan.getString('layout'),
        thumbnail,
        proxy,
      }
    : undefined;
}

function readScans(config: Config): Map<string, Scan> {
  const scans = new Map<string, Scan>();
  (config.getOptionalConfigArray('media.ingest') ?? []).forEach((entry, i) => {
    const scan = readScan(entry, `media.ingest[${i}]`);
    if (scan) {
      scans.set(entry.getString('id'), scan);
    }
  });
  return scans;
}

/**
 * Has thumbnails and proxies made by the worker in `temporal/media-worker`, for scans
 * with `derive`. It does no access checks.
 *
 * @public
 */
export class MediaDeriver {
  private readonly scans: Map<string, Scan>;
  private readonly namespace: string;
  private readonly taskQueue: string;
  private readonly temporal: TemporalClientService;
  private readonly stores: MediaStoresService;

  /** Throws if the config is wrong, but not if Temporal is down. */
  constructor(options: {
    config: Config;
    temporal: TemporalClientService;
    stores: MediaStoresService;
  }) {
    const { config, temporal, stores } = options;
    this.temporal = temporal;
    this.stores = stores;
    this.scans = readScans(config);
    this.namespace =
      config.getOptionalString('media.derive.namespace') ?? 'default';
    this.taskQueue =
      config.getOptionalString('media.derive.taskQueue') ?? 'media';
    if (this.scans.size && !readTemporalConfig(config).connections.length) {
      throw new InputError(
        'Invalid config at media.ingest: derive needs a cluster in temporal.connections',
      );
    }
  }

  private async findScan(id: string): Promise<Scan | undefined> {
    const known = this.scans.get(id);
    if (known) {
      return known;
    }
    const { scans } = await this.stores.listScans();
    const scan = scans.find(({ config }) => config.id === id);
    try {
      return scan && readScan(new ConfigReader(scan.config), 'spec.media.scan');
    } catch {
      return undefined; // The catalog module says what is wrong with it.
    }
  }

  /**
   * What can be made for an asset, and from which file. Undefined if its scan has no
   * `derive`, or if none of its files can be used.
   */
  async plan(
    scanId: string | undefined,
    spec: Pick<MediaAssetSpec, 'type' | 'files'>,
  ): Promise<MediaDerivePlan | undefined> {
    const scan = scanId === undefined ? undefined : await this.findScan(scanId);
    if (!scan) {
      return undefined;
    }
    const { type, files } = spec;
    const { store } = scan;
    // The results go beside it, where the scan finds them.
    const source = (['original', 'mezzanine', 'proxy'] as const)
      .flatMap(role => files.filter(file => file.role === role))
      .find(
        file =>
          file.store === store &&
          (!scan.path || file.path.startsWith(`${scan.path}/`)) &&
          file.mimeType.startsWith(`${type}/`) &&
          // Browsers show it as it is, and it can refer to other files.
          file.mimeType !== 'image/svg+xml',
      );
    if (!source) {
      return undefined;
    }
    const slash = source.path.lastIndexOf('/') + 1;
    const name = source.path.slice(slash);
    const stem = name.slice(0, name.lastIndexOf('.'));
    const prefix =
      source.path.slice(0, slash) +
      (scan.layout === 'flat'
        ? `${readMediaFileName(stem, source.mimeType, true).base}.`
        : '');
    const lacks = (role: string) => files.every(file => file.role !== role);
    return {
      type,
      store,
      source,
      ...(scan.thumbnail &&
        type !== 'audio' &&
        lacks('thumbnail') && { thumbnail: `${prefix}thumb.jpg` }),
      ...(scan.proxy &&
        type !== 'image' &&
        lacks('proxy') && {
          proxy: `${prefix}proxy.${type === 'audio' ? 'm4a' : 'mp4'}`,
        }),
    };
  }

  /** How the last run for this file went. */
  async getStatus(
    plan: MediaDerivePlan,
    etag: string,
  ): Promise<MediaDeriveStatus> {
    const client = await this.temporal.getClient(this.namespace);
    return client.withDeadline(Date.now() + DEADLINE_MS, async () => {
      const handle = client.workflow.getHandle(this.workflowId(plan));
      let description;
      try {
        description = await handle.describe();
      } catch (error) {
        if (isNamed(error, 'WorkflowNotFoundError')) {
          return { state: 'none', isCurrent: false };
        }
        throw error;
      }
      const { status, memo } = description;
      const asked = (memo?.asked ?? []) as string[];
      const isCurrent =
        memo?.version === hash(etag) &&
        (['thumbnail', 'proxy'] as const).every(
          kind => !plan[kind] || asked.includes(kind),
        );
      if (status.name === 'RUNNING') {
        return { state: 'running', isCurrent };
      }
      if (status.name === 'COMPLETED') {
        const result = (await handle.result()) as DeriveMediaResult;
        return { state: 'done', isCurrent, result };
      }
      let reason = 'It was stopped';
      if (status.name === 'FAILED') {
        reason = 'It failed. Temporal says why';
        try {
          await handle.result();
        } catch (error) {
          // Only what the worker wrote for users. Others can say where the file is.
          for (let e = error as any; e; e = e.cause) {
            if (e.type === 'MediaProblem') {
              reason = e.message;
            }
          }
        }
      }
      return { state: 'failed', isCurrent, reason };
    });
  }

  /**
   * Starts making what is missing. Gives false if that is already running, as there is
   * at most one run at a time for a file.
   */
  async start(plan: MediaDerivePlan, etag: string): Promise<boolean> {
    const { type, store, source, thumbnail, proxy } = plan;
    const { target } = await this.stores.store(store);
    const input: DeriveMediaInput = {
      type,
      store,
      ...(target && { target }),
      source: { path: source.path, etag },
      ...(thumbnail && { thumbnail }),
      ...(proxy && { proxy }),
    };
    const client = await this.temporal.getClient(this.namespace);
    try {
      await client.withDeadline(Date.now() + DEADLINE_MS, () =>
        client.workflow.start(DERIVE_MEDIA_WORKFLOW, {
          taskQueue: this.taskQueue,
          workflowId: this.workflowId(plan),
          workflowIdReusePolicy: 'ALLOW_DUPLICATE',
          workflowIdConflictPolicy: 'FAIL',
          args: [input],
          memo: {
            version: hash(etag),
            asked: [thumbnail && 'thumbnail', proxy && 'proxy'].filter(Boolean),
          },
        }),
      );
      return true;
    } catch (error) {
      if (isNamed(error, 'WorkflowExecutionAlreadyStartedError')) {
        return false;
      }
      throw error;
    }
  }

  /** Doesn't say which file it is for, as more people can see it. */
  private workflowId({ store, source }: MediaDerivePlan): string {
    return `derive-media-${hash(store, source.path)}`;
  }
}

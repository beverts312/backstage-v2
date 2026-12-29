import { LoggerService } from '@backstage/backend-plugin-api';
import { MediaAssetSpec } from '@beverts312/backstage-plugin-media-common';
import {
  DeriveMediaResult,
  MediaDeriver,
  MediaFileInfo,
} from '@beverts312/backstage-plugin-media-node';
import { AssetGroup } from './grouping';
import { inParallel } from './inParallel';

/** An asset to make files for. */
export interface DeriveAsset {
  key: string;
  spec: Pick<MediaAssetSpec, 'type' | 'files'>;
}

/**
 * Has the thumbnails and proxies that a scan misses made, and remembers what that says
 * about the originals. The files themselves are for the next scans to find.
 */
export class ScanDeriver {
  /** By the path of the source, for one version of it. */
  private readonly details = new Map<
    string,
    { etag: string; result: DeriveMediaResult }
  >();
  /** Sources with nothing left to ask Temporal, so that a scan stays quick. */
  private readonly settled = new Map<
    string,
    { key: string; reason?: string }
  >();

  constructor(
    private readonly options: {
      scanId: string;
      deriver: MediaDeriver;
      logger: LoggerService;
    },
  ) {}

  /** Adds how long and big the files are, as far as that is known. */
  addDetails(groups: AssetGroup[]) {
    for (const group of groups) {
      for (const { path, etag } of group.found) {
        const known = this.details.get(path);
        const file = group.files.find(f => f.path === path);
        if (file && known?.etag === etag) {
          const { duration, ...others } = known.result;
          Object.assign(file, others);
          if (duration) {
            group.duration = duration;
          }
        }
      }
    }
  }

  /**
   * Starts what is missing. Gives whether it now knows more for `addDetails`. If
   * Temporal can't be reached that is a problem to report, but the scan goes on.
   */
  async run(
    assets: DeriveAsset[],
    infos: MediaFileInfo[],
    problems: Map<string, string>,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const { scanId, deriver, logger } = this.options;
    const etags = new Map(infos.map(({ path, etag }) => [path, etag]));
    for (const known of [this.details, this.settled]) {
      for (const path of known.keys()) {
        if (!etags.has(path)) {
          known.delete(path);
        }
      }
    }
    let hasNews = false;
    let started = 0;
    try {
      await inParallel(assets, async ({ key, spec }) => {
        const plan = await deriver.plan(scanId, spec);
        const etag = plan && etags.get(plan.source.path);
        if (!plan || !etag || signal?.aborted) {
          return;
        }
        const { path } = plan.source;
        const version = JSON.stringify([etag, plan.thumbnail, plan.proxy]);
        const fail = (reason: string) =>
          problems.set(
            `derive ${key}`,
            `Could not make a thumbnail or proxy of ${path}: ${reason}`,
          );
        const before = this.settled.get(path);
        if (before?.key === version) {
          if (before.reason) {
            fail(before.reason);
          }
          return;
        }
        const { state, isCurrent, result, reason } = await deriver.getStatus(
          plan,
          etag,
        );
        if (state === 'running') {
          return;
        }
        if ((plan.thumbnail || plan.proxy) && !isCurrent) {
          if (await deriver.start(plan, etag)) {
            started++;
          }
          return;
        }
        // Once is enough: if someone deletes what it made, or it can't be made, only
        // they can ask for it again.
        this.settled.set(path, { key: version, reason });
        if (reason) {
          fail(reason);
        }
        if (result && isCurrent) {
          this.details.set(path, { etag, result });
          hasNews = true;
        }
      });
    } catch (error) {
      problems.set(
        'derive',
        `Could not ask Temporal for thumbnails and proxies, so that waits for the next scan: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
    if (started) {
      logger.info(`Asked Temporal to make files for ${started} assets`);
    }
    return hasNews;
  }
}

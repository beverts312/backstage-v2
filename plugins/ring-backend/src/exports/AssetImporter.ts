import {
  BackstageCredentials,
  BackstageUserPrincipal,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MEDIA_ASSET_KIND,
  MediaImportInfo,
} from '@beverts312/backstage-plugin-media-common';
import { RING_PROVIDER_ID } from '@beverts312/backstage-plugin-ring-common';
import { DEVICE_KIND } from '@beverts312/backstage-plugin-smart-home-common';
import { ExportStore, StoredExport } from './ExportStore';
import { MediaApi } from './MediaApi';

type UserCredentials = BackstageCredentials<BackstageUserPrincipal>;

/** What to run on each new asset, if the user may. */
const WORKFLOWS = ['metadata', 'thumbnail'];
const LOOK_EVERY_MS = 2_000;
/** The catalog can take a while to have a new asset. */
const CATALOG_TIMEOUT_MS = 5 * 60_000;

interface Job {
  exportId: string;
  credentials: UserCredentials;
  /** What happened and when, in the language and time zone of the user. */
  title: string;
}

const messageOf = (error: unknown) =>
  ResponseError.is(error)
    ? error.cause.message
    : 'The media plugin could not be reached';

/**
 * Makes media assets of recordings once they are exported, as the user who asked for it.
 * For that it has their credentials, in memory only. So after a restart, or if they expire
 * first, the user has to choose **Import**.
 */
export class AssetImporter {
  private readonly jobs = new Map<string, Job>();
  /** The IDs of the exports whose import runs. The catalog may not know their assets yet. */
  private readonly running = new Set<string>();
  private timer?: NodeJS.Timeout;
  private isLooking = false;
  private isStopped = false;

  constructor(
    private readonly options: {
      catalog: CatalogService;
      exports: ExportStore;
      logger: LoggerService;
      media: MediaApi;
      onChange: () => void;
      lookEveryMs?: number;
    },
  ) {}

  /** Imports one when it is exported, or now if it is. */
  async add(job: Job): Promise<void> {
    if (this.running.has(job.exportId)) {
      return;
    }
    await this.options.exports.setImport(job.exportId, { status: 'waiting' });
    this.jobs.set(job.exportId, job);
    this.schedule();
  }

  stop() {
    this.isStopped = true;
    clearTimeout(this.timer);
  }

  private schedule() {
    if (this.timer || this.isLooking || this.isStopped || !this.jobs.size) {
      return;
    }
    this.timer = setTimeout(async () => {
      this.timer = undefined;
      this.isLooking = true;
      try {
        for (const job of [...this.jobs.values()]) {
          await this.look(job);
        }
      } catch (error) {
        this.options.logger.error(
          'Could not look for Ring imports',
          error as Error,
        );
      }
      this.isLooking = false;
      this.schedule();
    }, this.options.lookEveryMs ?? LOOK_EVERY_MS);
    this.timer.unref();
  }

  private async look(job: Job) {
    const { exports, logger, onChange } = this.options;
    const { exportId, credentials } = job;
    const item = await exports.get(exportId);
    if (this.isStopped) {
      return;
    }
    const isExpired =
      credentials.expiresAt !== undefined &&
      credentials.expiresAt <= new Date();
    if (item?.status !== 'done' && !isExpired) {
      // Also if it failed, as someone can try it again.
      await exports.setImport(exportId, { status: 'waiting' });
      return;
    }
    // Before it runs, so that nothing is ever imported twice.
    if (this.jobs.get(exportId) === job) {
      this.jobs.delete(exportId);
    }
    if (!item) {
      return;
    }
    if (isExpired) {
      await exports.setImport(exportId, {
        status: 'failed',
        error: 'The export took too long',
      });
      onChange();
      return;
    }
    // Others don't have to wait for the catalog to have this one.
    const alive = setInterval(
      () => exports.setImport(exportId, { status: 'waiting' }).catch(() => {}),
      20_000,
    );
    this.running.add(exportId);
    this.import(item, job)
      .then(
        error => ({ status: 'done' as const, ...(error && { error }) }),
        error => {
          logger.warn(`Could not import a Ring recording: ${error}`);
          return { status: 'failed' as const, error: messageOf(error) };
        },
      )
      .then(state => {
        clearInterval(alive);
        return exports.setImport(exportId, state);
      })
      .then(onChange)
      .catch(error => logger.error('Could not end a Ring import', error))
      .finally(() => this.running.delete(exportId));
  }

  /** @returns What did not work, though there are assets. */
  private async import(
    item: StoredExport,
    { credentials, title }: Job,
  ): Promise<string | undefined> {
    const { catalog, media } = this.options;
    const user = credentials.principal.userEntityRef;
    const info = await media.getImportInfo(item.bucketRef, credentials);
    const { items: devices } = await catalog.getEntities(
      {
        filter: {
          kind: DEVICE_KIND,
          'spec.provider': RING_PROVIDER_ID,
          'spec.deviceId': item.deviceId,
        },
        fields: ['kind', 'metadata'],
      },
      { credentials },
    );
    const device = devices.at(0);
    const name = device?.metadata.title ?? device?.metadata.name ?? 'Ring';
    const assets: string[] = [];
    for (const [i, { key }] of item.files.entries()) {
      if (await this.isImported(item.bucketRef, key, credentials)) {
        continue;
      }
      const part =
        item.files.length > 1 ? ` (${i + 1} of ${item.files.length})` : '';
      const { entityRef } = await media.importAsset(
        {
          bucket: item.bucketRef,
          path: key,
          details: { title: `${name}: ${title}${part}`, tags: [] },
          ...(device && { relatedTo: [stringifyEntityRef(device)] }),
          capturedAt: item.files[i - 1]?.end ?? item.start.toISOString(),
          // Footage is for others only if the user says so later. In a public bucket,
          // an asset has to be for everyone.
          sharing: {
            owner: user,
            ...(!info.isPublic && { access: { readers: [user] } }),
          },
        },
        credentials,
      );
      assets.push(entityRef);
    }
    return this.startWorkflows(assets, info, credentials);
  }

  private async startWorkflows(
    assets: string[],
    info: MediaImportInfo,
    credentials: UserCredentials,
  ): Promise<string | undefined> {
    const { catalog, logger, media } = this.options;
    const workflows = WORKFLOWS.flatMap(
      id =>
        info.workflows?.find(
          workflow =>
            workflow.id === id &&
            workflow.types.includes('video') &&
            // The media plugin starts those itself.
            !workflow.isAutomatic,
        ) ?? [],
    );
    const problems = new Set<string>();
    const deadline = Date.now() + CATALOG_TIMEOUT_MS;
    for (const asset of assets) {
      // Workers need it from there. Events also link to it only then.
      let isThere = false;
      while (!isThere && !this.isStopped && Date.now() < deadline) {
        isThere = Boolean(
          await catalog
            .getEntityByRef(asset, { credentials })
            .catch(() => undefined),
        );
        if (!isThere) {
          await new Promise(resolve => {
            setTimeout(resolve, this.options.lookEveryMs ?? LOOK_EVERY_MS);
          });
        }
      }
      if (!isThere) {
        problems.add('The catalog does not have the asset yet');
        break;
      }
      for (const { id, title } of workflows) {
        try {
          await media.startWorkflow(asset, id, credentials);
        } catch (error) {
          logger.warn(`Could not start ${id} for ${asset}: ${error}`);
          problems.add(`${title} did not start: ${messageOf(error)}`);
        }
      }
    }
    return problems.size ? [...problems].join('. ') : undefined;
  }

  private async isImported(
    bucketRef: string,
    key: string,
    credentials: UserCredentials,
  ): Promise<boolean> {
    const { items } = await this.options.catalog.getEntities(
      {
        filter: { kind: MEDIA_ASSET_KIND, 'spec.files.path': key },
        fields: ['spec.files'],
      },
      { credentials },
    );
    return items.some(
      ({ spec }) =>
        Array.isArray(spec?.files) &&
        spec.files.some(
          (file: any) => file?.store === bucketRef && file?.path === key,
        ),
    );
  }
}

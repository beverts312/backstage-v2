import {
  BackstageCredentials,
  BackstageUserPrincipal,
  LoggerService,
} from '@backstage/backend-plugin-api';
import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  RingBucketList,
  RingExport,
  RingExportRequest,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';
import {
  getBucketLocation,
  getFilesystemMounts,
  isUsableKey,
} from '@beverts312/backstage-plugin-storage-common';
import { StorageService } from '@beverts312/backstage-plugin-storage-node';
import { ExportTarget, openDestination } from './destination';
import {
  ExportedFile,
  ExportStore,
  NewExport,
  StoredExport,
} from './ExportStore';
import { toFolderName } from './names';
import { AssetImporter } from './AssetImporter';
import { RingExporter } from './RingExporter';

type UserCredentials = BackstageCredentials<BackstageUserPrincipal>;

/** As many as one request can have, so that all of those can be followed. */
const LATEST = 100;
const withoutSlashes = (folder: string) => folder.replace(/^\/+|\/+$/g, '');
const MAX_LENGTH_MS = 24 * 3600_000;

const isWritten = ({ isPending }: ExportedFile) => !isPending;

/** Without what is only for the backend. */
export const toPublicExport = (item: StoredExport): RingExport => ({
  id: item.id,
  eventId: item.eventId,
  deviceId: item.deviceId,
  kind: item.kind,
  start: item.start.toISOString(),
  end: item.end.toISOString(),
  bucketRef: item.bucketRef,
  status: item.status,
  ...(item.error && { error: item.error }),
  ...(item.import && { import: item.import }),
  files: item.files.filter(isWritten).map(({ key, size, isPartial }, i) => ({
    key,
    size,
    isPartial,
    start: item.files[i - 1]?.end ?? item.start.toISOString(),
  })),
});

/** What people can do with exports. It doesn't check permissions. */
export class ExportController {
  private readonly defaultBucket?: string;
  private readonly defaultFolder: string;

  constructor(
    private readonly options: {
      catalog: CatalogService;
      config: Config;
      exporter: RingExporter;
      importer: AssetImporter;
      exports: ExportStore;
      logger: LoggerService;
      ring: RingService;
      storage: StorageService;
    },
  ) {
    const bucket = options.config.getOptionalString('ring.export.bucket');
    try {
      this.defaultBucket =
        bucket &&
        stringifyEntityRef(parseEntityRef(bucket, { defaultKind: 'Resource' }));
    } catch {
      throw new InputError(
        `Invalid config at ring.export.bucket: '${bucket}' is not an entity ref`,
      );
    }
    const folder =
      options.config.getOptionalString('ring.export.folder') ?? 'ring';
    this.defaultFolder = withoutSlashes(folder);
    if (this.defaultFolder && !isUsableKey(this.defaultFolder)) {
      throw new InputError(
        `Invalid config at ring.export.folder: '${folder}' can not be used as a folder`,
      );
    }
  }

  /** Those in the catalog that the user can see, and the file systems that Backstage mounts. */
  async listBuckets(credentials: UserCredentials): Promise<RingBucketList> {
    const { items } = await this.options.catalog.getEntities(
      {
        filter: { kind: 'Resource', 'spec.type': ['bucket', 'filesystem'] },
      },
      { credentials },
    );
    const buckets = items
      .filter(
        entity =>
          getBucketLocation(entity) ||
          this.options.storage.openFilesystem(getFilesystemMounts(entity)),
      )
      .map(entity => ({
        ref: stringifyEntityRef(entity),
        title: entity.metadata.title ?? entity.metadata.name,
        isPublic: entity.spec?.publicAccess === true,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
    const hasDefault = buckets.some(({ ref }) => ref === this.defaultBucket);
    return {
      items: buckets,
      ...(hasDefault && { defaultRef: this.defaultBucket }),
      defaultFolder: this.defaultFolder,
    };
  }

  async listLatest(): Promise<RingExport[]> {
    return (await this.options.exports.listLatest(LATEST)).map(toPublicExport);
  }

  /** Copies each only once, unless its files are gone. */
  async add(
    credentials: UserCredentials,
    request: RingExportRequest,
  ): Promise<{ items: RingExport[]; existing: string[] }> {
    const { exporter, exports, importer, ring } = this.options;
    const { bucketRef, audio, events, importAssets } = request;
    const folder = withoutSlashes(request.folder);
    if (folder && !isUsableKey(folder)) {
      throw new InputError('This folder has a name that can not be used');
    }
    const target = await this.findBucket(bucketRef, credentials);
    const names = new Map(
      (await ring.listDevices()).map(({ deviceId, name }) => [deviceId, name]),
    );
    const wanted = events.map((event): NewExport => {
      const start = new Date(event.start);
      const end = new Date(event.end);
      const length = end.getTime() - start.getTime();
      if (!(length > 0 && length < MAX_LENGTH_MS && end <= new Date())) {
        throw new InputError('Invalid times of an event');
      }
      const name = names.get(event.deviceId);
      if (name === undefined) {
        throw new NotFoundError('The Ring account does not have this device');
      }
      return {
        eventId: event.id,
        deviceId: event.deviceId,
        kind: event.kind,
        start,
        end,
        audio,
        bucketRef: stringifyEntityRef(
          parseEntityRef(bucketRef, { defaultKind: 'Resource' }),
        ),
        target,
        folder: [folder, toFolderName(name)].filter(Boolean).join('/'),
        createdBy: credentials.principal.userEntityRef,
      };
    });

    const ids = wanted.map(({ eventId }) => eventId);
    const existing: string[] = [];
    for (const item of await exports.listByEvents(ids)) {
      const to = wanted.find(({ eventId }) => eventId === item.eventId)!;
      if (!(await this.runAgain(item, to))) {
        existing.push(item.eventId);
      }
    }
    await exports.add(wanted);
    if (importAssets) {
      for (const { id, eventId } of await exports.listByEvents(ids)) {
        const { title } = events.find(event => event.id === eventId)!;
        await importer.add({ exportId: id, credentials, title: title ?? '' });
      }
    }
    exporter.look();
    const items = await exports.listByEvents(ids);
    return {
      items: items
        .sort((a, b) => b.start.getTime() - a.start.getTime())
        .map(toPublicExport),
      existing,
    };
  }

  async retry(credentials: UserCredentials, id: string): Promise<RingExport> {
    const { exporter, exports } = this.options;
    const item = await exports.get(id);
    if (!item) {
      throw new NotFoundError('There is no such export');
    }
    // It may have moved, or be out of sight.
    await this.findBucket(item.bucketRef, credentials);
    if (item.status !== 'failed' || !(await exports.restart(item))) {
      throw new ConflictError('This export did not fail');
    }
    exporter.look();
    return toPublicExport((await exports.get(id))!);
  }

  /** Whether it was started again: it failed, or someone deleted a file. */
  private async runAgain(item: StoredExport, to: NewExport): Promise<boolean> {
    const { exports, logger, storage } = this.options;
    if (item.status === 'queued' || item.status === 'running') {
      return false;
    }
    if (item.status === 'done') {
      try {
        const destination = await openDestination(storage, item.target);
        const files = await Promise.all(
          item.files.map(({ key }) => destination.head(key)),
        );
        if (files.every(Boolean)) {
          return false;
        }
      } catch (error) {
        logger.warn(`Could not look for exported recordings: ${error}`);
        return false;
      }
    }
    return exports.restart(item, to);
  }

  private async findBucket(
    ref: string,
    credentials: UserCredentials,
  ): Promise<ExportTarget> {
    const { catalog, storage } = this.options;
    let entity: Entity | undefined;
    try {
      entity = await catalog.getEntityByRef(
        parseEntityRef(ref, { defaultKind: 'Resource' }),
        { credentials },
      );
    } catch (error) {
      if (error instanceof TypeError) {
        throw new InputError('The bucket has to be an entity ref');
      }
      throw error;
    }
    const mounts = entity ? getFilesystemMounts(entity) : [];
    if (storage.openFilesystem(mounts)) {
      return { filesystem: mounts };
    }
    const location = entity && getBucketLocation(entity);
    if (!location) {
      throw new NotFoundError(
        'The catalog has no S3 or Cloud Storage bucket, or file system that Backstage mounts, with this name',
      );
    }
    const { vendor, bucket, region, accountRef } = location;
    if (vendor !== 'aws') {
      return { vendor, bucket };
    }
    const account =
      accountRef && (await catalog.getEntityByRef(accountRef, { credentials }));
    const spec = account ? getCloudResourceSpec(account) : undefined;
    const accountId =
      spec?.success && 'accountId' in spec.data
        ? spec.data.accountId
        : undefined;
    if (typeof accountId !== 'string') {
      throw new InputError(
        "The bucket's entity needs an account with an accountId",
      );
    }
    return { vendor, bucket, accountId, ...(region && { region }) };
  }
}

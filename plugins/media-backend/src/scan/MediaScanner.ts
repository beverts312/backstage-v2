import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getMediaFormat,
  MediaAssetType,
  MediaScanFile,
  MediaScanFileList,
} from '@beverts312/backstage-plugin-media-common';
import {
  MEDIA_ENTITIES_FOLDER,
  MediaDefaults,
  MediaFileInfo,
  MediaStoreLocation,
  MediaStoresService,
} from '@beverts312/backstage-plugin-media-node';
import { hasHiddenPart } from '@beverts312/backstage-plugin-storage-common';
import { guard } from '../guard';
import { getLibraryPaths } from './library';
import { SavedScan, ScanStore } from './ScanStore';

const PAGE_SIZE = 1000;
/** A list of a large folder on a NAS can take longer than this. */
const HEARTBEAT_MS = 30_000;
/** After how long without a heartbeat something else goes on with a scan. */
const STALE_MS = 2 * 60_000;
const KEEP_MS = 30 * 24 * 60 * 60_000;
/** How long the paths of the library are kept, for those who look at results. */
const LIBRARY_MS = 10_000;

/** Errors with words for users, from `guard`. */
const FOR_USERS = [
  'ConflictError',
  'InputError',
  'NotFoundError',
  'ServiceUnavailableError',
];

/** Looks for media files without an asset, in the background. Does not check permissions. */
export class MediaScanner {
  private isShutDown = false;
  private readonly libraries = new Map<
    string,
    { paths: Promise<Set<string>>; until: number }
  >();

  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      configured: Map<string, MediaStoreLocation>;
      defaults: MediaDefaults;
      logger: LoggerService;
      scans: ScanStore;
      stores: MediaStoresService;
      /** For tests. */
      pageSize?: number;
    },
  ) {}

  /** Starts a scan, or gives the one that is running for the same folder. */
  async start(options: {
    bucket: string;
    /** Empty for all of it, or ends in a slash. */
    folder: string;
    startedBy: string;
  }): Promise<SavedScan> {
    const { scan, isNew } = await this.options.scans.start(options);
    if (isNew) {
      this.run(scan);
    }
    return scan;
  }

  /** Goes on with scans whose backend is gone, and deletes old ones. */
  async maintain(): Promise<void> {
    const { logger, scans } = this.options;
    await scans.prune(new Date(Date.now() - KEEP_MS));
    for (const scan of await scans.claimStale(
      new Date(Date.now() - STALE_MS),
    )) {
      logger.info(`Going on with the scan ${scan.id} of ${scan.bucket}`);
      this.run(scan);
    }
  }

  /** Leaves running scans for the next backend. */
  shutDown() {
    this.isShutDown = true;
  }

  /** What a scan found, without files that have an asset by now. */
  async listFiles(
    scan: SavedScan,
    options: {
      after?: string;
      limit: number;
      type?: MediaAssetType;
      search?: string;
    },
  ): Promise<MediaScanFileList> {
    const { logger, scans } = this.options;
    const { limit } = options;
    const library = await guard(logger, 'read which files have an asset', () =>
      this.getLibrary(scan.bucket),
    );
    const files: MediaScanFile[] = [];
    let { after } = options;
    for (;;) {
      // One more, to know whether there are others.
      const rows = await scans.listFiles(scan.id, {
        ...options,
        after,
        limit: limit + 1,
      });
      const known = rows.filter(({ path }) => library.has(path));
      await scans.forget(
        scan.bucket,
        known.map(({ path }) => path),
      );
      files.push(...rows.filter(({ path }) => !library.has(path)));
      if (files.length > limit) {
        const page = files.slice(0, limit);
        return { files: page, nextAfter: page[limit - 1].path };
      }
      if (rows.length <= limit) {
        return { files };
      }
      after = rows[rows.length - 1].path;
    }
  }

  private getLibrary(bucket: string): Promise<Set<string>> {
    const now = Date.now();
    const cached = this.libraries.get(bucket);
    if (cached && cached.until > now) {
      return cached.paths;
    }
    const paths = getLibraryPaths(this.options, bucket);
    this.libraries.set(bucket, { paths, until: now + LIBRARY_MS });
    paths.catch(() => this.libraries.delete(bucket));
    return paths;
  }

  /** Runs on its own. Never rejects. */
  private async run(scan: SavedScan): Promise<void> {
    const { logger, scans } = this.options;
    const { id, bucket } = scan;
    const timer = setInterval(() => {
      scans
        .beat(id)
        .catch(error =>
          logger.warn(`Could not update the scan ${id}: ${error}`),
        );
    }, HEARTBEAT_MS);
    timer.unref();
    try {
      await this.scanPages(scan);
    } catch (error) {
      if (this.isShutDown) {
        return;
      }
      const { name, message } = error as Error;
      logger.error(`The scan ${id} of ${bucket} failed: ${message}`);
      await scans
        .end(
          id,
          'failed',
          FOR_USERS.includes(name)
            ? message
            : 'Something went wrong. Try to scan again.',
        )
        // It has no heartbeat any more, so it is tried again.
        .catch(e => logger.error(`Could not end the scan ${id}: ${e}`));
    } finally {
      clearInterval(timer);
    }
  }

  private async scanPages({ id, bucket, folder, pageToken }: SavedScan) {
    const { logger, pageSize = PAGE_SIZE, scans, stores } = this.options;
    const store = await guard(logger, `open ${bucket}`, () =>
      stores.store(bucket),
    );
    // Not one from before the scan.
    const library = await guard(logger, 'read which files have an asset', () =>
      getLibraryPaths(this.options, bucket),
    );
    const made = await guard(logger, 'read where Backstage puts files', () =>
      this.getMadeFolders(bucket),
    );
    const list = (from?: string) =>
      guard(logger, `list the files in ${bucket}`, () =>
        store.list({
          ...(folder && { folder: folder.slice(0, -1) }),
          ...{ recursive: true, maxResults: pageSize, pageToken: from },
        }),
      );
    let token = pageToken;
    while (!this.isShutDown) {
      const page = await list(token);
      const isSaved = await scans.savePage(id, {
        token,
        nextToken: page.nextPageToken,
        seen: page.files.length,
        files: page.files.flatMap(file => toFound(made, library, file)),
      });
      if (!isSaved || page.nextPageToken === undefined) {
        return;
      }
      token = page.nextPageToken;
    }
  }

  /** The folders in a bucket with what Backstage makes, also if its asset is gone. */
  private async getMadeFolders(bucket: string): Promise<string[]> {
    const { defaults, stores } = this.options;
    return [
      ...Object.values(defaults).map(ref => ({ bucket: ref, path: '' })),
      ...(await stores.listOutputPlaces()),
    ]
      .filter(place => place.bucket === bucket)
      .map(({ path }) => `${path && `${path}/`}${MEDIA_ENTITIES_FOLDER}/`);
  }
}

function toFound(
  made: string[],
  library: Set<string>,
  { path, size, updated }: MediaFileInfo,
): MediaScanFile[] {
  const type = getMediaFormat(path)?.type;
  const isMade = made.some(folder => path.startsWith(folder));
  return type && !isMade && !hasHiddenPart(path) && !library.has(path)
    ? [{ path, type, size, updated: updated.toISOString() }]
    : [];
}

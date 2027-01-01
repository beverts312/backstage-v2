import { LoggerService } from '@backstage/backend-plugin-api';
import { EventsService } from '@backstage/plugin-events-node';
import {
  FileChange,
  RepoFile,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  GCS_OBJECTS_CHANGED_TOPIC,
  GcsBucket,
  GcsObjectInfo,
  GcsObjectsChangedPayload,
} from '@beverts312/backstage-plugin-gcs-node';
import { guard } from './guard';
import { PeopleStore, Snapshot } from './types';

/** How many files to download at the same time. */
const CONCURRENCY = 10;

interface StoredFile extends RepoFile {
  etag: string;
}

/**
 * People in a Google Cloud Storage bucket, with an object for each file. Who made the
 * last change is in its metadata.
 */
export class BucketPeopleStore implements PeopleStore {
  /** As of the last read, by path, so that only what changed is downloaded. */
  private known = new Map<string, StoredFile>();

  constructor(
    private readonly options: {
      bucket: GcsBucket;
      events: EventsService;
      folder: string;
      logger: LoggerService;
    },
  ) {}

  get folder() {
    return this.options.folder;
  }

  /** The object's page in Google Cloud, which asks for a Google sign-in. */
  urlOf(path: string) {
    const { name, prefix } = this.options.bucket;
    const encoded = `${prefix}${path}`
      .split('/')
      .map(encodeURIComponent)
      .join('/');
    return `https://storage.cloud.google.com/${name}/${encoded}`;
  }

  async read(): Promise<Snapshot> {
    const files = await this.guard('read the catalog bucket', () =>
      this.readFiles(),
    );
    const etags = new Map(files.map(({ path, etag }) => [path, etag]));
    return {
      files,
      write: async ({ changes, user }) => {
        await this.guard('write to the catalog bucket', () =>
          this.writeAll(changes, files, etags, user),
        );
        await this.announce(changes.map(({ path }) => path));
        return {};
      },
    };
  }

  private async readFiles(): Promise<StoredFile[]> {
    const objects = await this.list();
    const files = new Map<string, StoredFile>();
    const queue = [...objects];
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const file = await this.readFile(next);
        if (file) {
          files.set(file.path, file);
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    this.known = files;
    return [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  private async list(): Promise<GcsObjectInfo[]> {
    const { bucket, folder } = this.options;
    const objects: GcsObjectInfo[] = [];
    let pageToken: string | undefined;
    do {
      // Recursive, as that leaves out names that can't be read.
      const page = await bucket.list({
        prefix: folder,
        recursive: true,
        pageToken,
      });
      objects.push(...page.objects);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return objects.filter(({ key }) =>
      /^[^/]+\.ya?ml$/.test(key.slice(folder.length + 1)),
    );
  }

  /** Undefined if it was deleted since it was listed. */
  private async readFile({
    key,
    etag,
  }: GcsObjectInfo): Promise<StoredFile | undefined> {
    const known = this.known.get(key);
    if (known?.etag === etag) {
      return known;
    }
    try {
      // If it is a newer one than was listed, writing it is a conflict.
      const content = await this.options.bucket.download(key);
      return { path: key, etag, content: content.toString('utf8') };
    } catch (error) {
      if ((error as Error).name === 'NotFoundError') {
        return undefined;
      }
      throw error;
    }
  }

  /**
   * A bucket can't change several objects at once. So this undoes what it did if one
   * fails, and deletes last, so that nothing is lost if Backstage stops halfway.
   */
  private async writeAll(
    changes: FileChange[],
    files: RepoFile[],
    etags: Map<string, string>,
    user: string,
  ) {
    const { bucket, logger } = this.options;
    const put = async (path: string, text: string, ifMatch: string | null) => {
      const { etag } = await bucket.put(path, Buffer.from(text), {
        contentType: 'application/yaml',
        metadata: { 'changed-by': user },
        ifMatch,
      });
      return etag;
    };
    const undo: Array<{ path: string; run: () => Promise<unknown> }> = [];
    const isDelete = ({ content }: FileChange) => Number(content === null);
    try {
      for (const { path, content } of [...changes].sort(
        (a, b) => isDelete(a) - isDelete(b),
      )) {
        const before = files.find(file => file.path === path)?.content;
        const etag = etags.get(path);
        if (content !== null) {
          const written = await put(path, content, etag ?? null);
          undo.push({
            path,
            run: () =>
              before === undefined
                ? bucket.delete(path, { ifMatch: written })
                : put(path, before, written),
          });
        } else if (before !== undefined) {
          await bucket.delete(path, { ifMatch: etag });
          undo.push({ path, run: () => put(path, before, null) });
        }
      }
    } catch (error) {
      for (const { path, run } of undo.reverse()) {
        try {
          await run();
        } catch (undoError) {
          logger.error(
            `Could not undo the change to ${path} in bucket ${bucket.name}: ${
              (undoError as Error).message
            }`,
          );
        }
      }
      throw error;
    }
  }

  /** Makes the catalog read the files now. Never throws, as it reads them later anyway. */
  private async announce(paths: string[]) {
    const { bucket, events, logger } = this.options;
    const eventPayload: GcsObjectsChangedPayload = {
      bucket: bucket.name,
      objects: paths.map(path => `${bucket.prefix}${path}`),
    };
    try {
      await events.publish({ topic: GCS_OBJECTS_CHANGED_TOPIC, eventPayload });
    } catch (error) {
      logger.warn(
        `Could not make the catalog read bucket ${bucket.name} again: ${
          (error as Error).message
        }`,
      );
    }
  }

  private guard<T>(what: string, action: () => Promise<T>) {
    const { bucket, logger } = this.options;
    return guard(logger, what, bucket.name, action);
  }
}

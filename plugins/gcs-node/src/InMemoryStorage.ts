import { PassThrough, Readable, Writable } from 'stream';
import { StorageBucketLike, StorageFileLike, StorageLike } from './types';

interface StoredObject {
  data: Buffer;
  contentType: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  generation: number;
  updated: Date;
}

function apiError(code: number, message: string) {
  return Object.assign(new Error(message), { code });
}

/** A Cloud Storage stand-in that keeps objects in memory. @internal */
export class InMemoryStorage implements StorageLike {
  private readonly objects = new Map<string, Map<string, StoredObject>>();
  private generation = 0;

  bucket(name: string): StorageBucketLike {
    if (!this.objects.has(name)) {
      this.objects.set(name, new Map());
    }
    const store = this.objects.get(name)!;
    const nextGeneration = () => ++this.generation;
    const toMetadata = (key: string, o: StoredObject) => ({
      name: key,
      size: String(o.data.length),
      contentType: o.contentType,
      generation: String(o.generation),
      updated: o.updated.toISOString(),
      ...(o.cacheControl ? { cacheControl: o.cacheControl } : {}),
      ...(o.metadata ? { metadata: o.metadata } : {}),
    });
    const write = (
      key: string,
      data: Buffer,
      options: {
        contentType: string;
        metadata?: Record<string, unknown>;
      },
    ) => {
      store.set(key, {
        data,
        contentType: options.contentType,
        cacheControl: options.metadata?.cacheControl as string | undefined,
        metadata: options.metadata?.metadata as
          | Record<string, string>
          | undefined,
        generation: nextGeneration(),
        updated: new Date(),
      });
    };
    const check = (
      key: string,
      options: { preconditionOpts?: { ifGenerationMatch: string | number } },
    ) => {
      const expected = options.preconditionOpts?.ifGenerationMatch;
      if (
        expected !== undefined &&
        Number(expected) !== (store.get(key)?.generation ?? 0)
      ) {
        throw apiError(412, 'Precondition failed');
      }
    };
    const file = (key: string): StorageFileLike => ({
      async save(data, options) {
        check(key, options);
        write(key, data, options);
      },
      createWriteStream(options) {
        const chunks: Buffer[] = [];
        return new Writable({
          write(chunk, _enc, cb) {
            chunks.push(Buffer.from(chunk));
            cb();
          },
          final(cb) {
            try {
              check(key, options);
            } catch (error) {
              cb(error as Error);
              return;
            }
            write(key, Buffer.concat(chunks), options);
            cb();
          },
        });
      },
      createReadStream(options) {
        const out = new PassThrough();
        process.nextTick(() => {
          const stored = store.get(key);
          if (!stored) {
            out.destroy(apiError(404, `No such object: ${key}`));
            return;
          }
          const end = options?.end === undefined ? undefined : options.end + 1;
          out.end(stored.data.subarray(options?.start ?? 0, end));
        });
        return out as Readable;
      },
      async getMetadata() {
        const stored = store.get(key);
        if (!stored) {
          throw apiError(404, `No such object: ${key}`);
        }
        return [toMetadata(key, stored)];
      },
      async download() {
        const stored = store.get(key);
        if (!stored) {
          throw apiError(404, `No such object: ${key}`);
        }
        return [stored.data];
      },
      /** Has what was asked for, but there is nothing at the address. */
      async getSignedUrl(options) {
        const { accessibleAt, expires, responseType, responseDisposition } =
          options;
        const url = new URL('https://gcs.invalid');
        url.pathname = [name, ...key.split('/')]
          .map(encodeURIComponent)
          .join('/');
        url.search = new URLSearchParams({
          'X-Goog-Expires': String((expires - accessibleAt) / 1000),
          ...(responseType ? { 'response-content-type': responseType } : {}),
          ...(responseDisposition
            ? { 'response-content-disposition': responseDisposition }
            : {}),
        }).toString();
        return [url.toString()];
      },
      async delete(options) {
        check(key, {
          preconditionOpts:
            options?.ifGenerationMatch === undefined
              ? undefined
              : { ifGenerationMatch: options.ifGenerationMatch },
        });
        if (!store.delete(key) && !options?.ignoreNotFound) {
          throw apiError(404, `No such object: ${key}`);
        }
        return [{}];
      },
    });
    return {
      file,
      async getFiles({ prefix, delimiter, maxResults, pageToken }) {
        // Files and folders share a page and its limit, as in Cloud Storage.
        const entries = new Set<string>();
        for (const key of store.keys()) {
          if (!key.startsWith(prefix)) {
            continue;
          }
          const cut = delimiter ? key.indexOf(delimiter, prefix.length) : -1;
          entries.add(cut >= 0 ? key.slice(0, cut + 1) : key);
        }
        const rest = [...entries]
          .sort()
          .filter(entry => pageToken === undefined || entry > pageToken);
        const page = rest.slice(0, maxResults);
        const isFolder = (entry: string) =>
          delimiter !== undefined &&
          entry.indexOf(delimiter, prefix.length) >= 0;
        return [
          page
            .filter(entry => !isFolder(entry))
            .map(entry => ({
              ...file(entry),
              metadata: toMetadata(entry, store.get(entry)!),
            })),
          page.length < rest.length
            ? { pageToken: page[page.length - 1] }
            : null,
          { prefixes: page.filter(isFolder) },
        ];
      },
    };
  }
}

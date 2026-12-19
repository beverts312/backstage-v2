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
    const file = (key: string): StorageFileLike => ({
      async save(data, options) {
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
      async delete(options) {
        if (!store.delete(key) && !options?.ignoreNotFound) {
          throw apiError(404, `No such object: ${key}`);
        }
        return [{}];
      },
    });
    return {
      file,
      async getFiles({ prefix, delimiter, maxResults }) {
        const files: StorageFileLike[] = [];
        const prefixes = new Set<string>();
        for (const [key, stored] of [...store.entries()].sort()) {
          if (!key.startsWith(prefix)) {
            continue;
          }
          const rest = key.slice(prefix.length);
          const cut = rest.indexOf(delimiter);
          if (cut >= 0) {
            prefixes.add(`${prefix}${rest.slice(0, cut + 1)}`);
          } else {
            files.push({
              ...file(key),
              metadata: toMetadata(key, stored),
            });
          }
        }
        const page = maxResults ? files.slice(0, maxResults) : files;
        return [page, null, { prefixes: [...prefixes] }];
      },
    };
  }
}

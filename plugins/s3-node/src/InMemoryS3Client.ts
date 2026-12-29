import { createHash } from 'crypto';
import { Readable } from 'stream';
import { ObjectHead, S3ClientLike } from './types';

interface StoredObject {
  data: Buffer;
  contentType: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  etag: string;
  lastModified: Date;
}

function notFound(name: string, key: string) {
  return Object.assign(new Error(`No such object: ${key}`), {
    name,
    $metadata: { httpStatusCode: 404 },
  });
}

async function readAll(body: Buffer | Readable): Promise<Buffer> {
  if (Buffer.isBuffer(body)) {
    return body;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/** An S3 stand-in that keeps objects in memory. @internal */
export class InMemoryS3Client implements S3ClientLike {
  private readonly buckets = new Map<string, Map<string, StoredObject>>();
  private writes = 0;

  private store(bucket: string) {
    if (!this.buckets.has(bucket)) {
      this.buckets.set(bucket, new Map());
    }
    return this.buckets.get(bucket)!;
  }

  private get(bucket: string, key: string, errorName: string) {
    const stored = this.store(bucket).get(key);
    if (!stored) {
      throw notFound(errorName, key);
    }
    return stored;
  }

  async putObject(input: Parameters<S3ClientLike['putObject']>[0]) {
    // Read everything first, so a failed stream stores nothing.
    const data = await readAll(input.body);
    const existing = this.store(input.bucket).get(input.key);
    if (
      input.ifMatch !== undefined &&
      input.ifMatch !== (existing?.etag ?? null)
    ) {
      throw Object.assign(new Error('Precondition failed'), {
        name: 'PreconditionFailed',
        $metadata: { httpStatusCode: 412 },
      });
    }
    this.store(input.bucket).set(input.key, {
      data,
      contentType: input.contentType,
      cacheControl: input.cacheControl,
      metadata: input.metadata
        ? Object.fromEntries(
            Object.entries(input.metadata).map(([k, v]) => [
              k.toLowerCase(),
              v,
            ]),
          )
        : undefined,
      // S3 uses the MD5; the write count makes rewrites with the same bytes
      // distinct too, which is enough for tests.
      etag: createHash('md5')
        .update(data)
        .update(String(++this.writes))
        .digest('hex'),
      lastModified: new Date(),
    });
  }

  async headObject(input: {
    bucket: string;
    key: string;
  }): Promise<ObjectHead> {
    const o = this.get(input.bucket, input.key, 'NotFound');
    return {
      size: o.data.length,
      contentType: o.contentType,
      etag: o.etag,
      lastModified: o.lastModified,
      ...(o.cacheControl ? { cacheControl: o.cacheControl } : {}),
      ...(o.metadata ? { metadata: o.metadata } : {}),
    };
  }

  async getObject(input: Parameters<S3ClientLike['getObject']>[0]) {
    const o = this.get(input.bucket, input.key, 'NoSuchKey');
    const { range } = input;
    const data = range ? o.data.subarray(range.start, range.end + 1) : o.data;
    return Readable.from([data]);
  }

  /** Has what was asked for, but there is nothing at the address. */
  async signGetObject(input: Parameters<S3ClientLike['signGetObject']>[0]) {
    const { bucket, key, expiresIn, contentType, contentDisposition } = input;
    const url = new URL('https://s3.invalid');
    url.pathname = [bucket, ...key.split('/')]
      .map(encodeURIComponent)
      .join('/');
    url.search = new URLSearchParams({
      'X-Amz-Expires': String(expiresIn),
      ...(contentType ? { 'response-content-type': contentType } : {}),
      ...(contentDisposition
        ? { 'response-content-disposition': contentDisposition }
        : {}),
    }).toString();
    return url.toString();
  }

  async deleteObject(input: { bucket: string; key: string }) {
    this.store(input.bucket).delete(input.key);
  }

  async listObjects(input: Parameters<S3ClientLike['listObjects']>[0]) {
    const { prefix, delimiter, maxKeys, continuationToken } = input;
    // Objects and folders come back in one key order, as S3 pages them.
    const entries: Array<{ name: string; object?: StoredObject }> = [];
    const seen = new Set<string>();
    for (const [key, object] of [...this.store(input.bucket).entries()].sort(
      ([a], [b]) => (a < b ? -1 : 1),
    )) {
      if (!key.startsWith(prefix)) {
        continue;
      }
      const rest = key.slice(prefix.length);
      const cut = delimiter ? rest.indexOf(delimiter) : -1;
      if (cut < 0) {
        entries.push({ name: key, object });
        continue;
      }
      const folder = `${prefix}${rest.slice(0, cut + 1)}`;
      if (!seen.has(folder)) {
        seen.add(folder);
        entries.push({ name: folder });
      }
    }
    const start = continuationToken
      ? entries.findIndex(e => e.name > continuationToken)
      : 0;
    const rest = start < 0 ? [] : entries.slice(start);
    const page = maxKeys ? rest.slice(0, maxKeys) : rest;
    const more = page.length < rest.length;
    return {
      objects: page.flatMap(({ name, object }) =>
        object
          ? [
              {
                key: name,
                size: object.data.length,
                etag: object.etag,
                lastModified: object.lastModified,
              },
            ]
          : [],
      ),
      prefixes: page.filter(e => !e.object).map(e => e.name),
      ...(more ? { nextContinuationToken: page[page.length - 1].name } : {}),
    };
  }
}

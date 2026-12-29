import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { Readable, Transform, pipeline } from 'stream';
import { S3BucketConfig, isAllowedContentType } from './config';
import { ObjectTooLargeError } from './errors';
import { normalizeKey, normalizePrefix } from './keys';
import { signedReadHeaders } from './signedUrls';
import {
  ObjectHead,
  S3Bucket,
  S3ClientLike,
  S3ListOptions,
  S3ListResult,
  S3ObjectInfo,
  S3PutOptions,
  S3ReadOptions,
  S3Service,
  S3SignedReadUrlOptions,
} from './types';

function isNotFound(error: unknown): boolean {
  const e = error as
    | { name?: string; $metadata?: { httpStatusCode?: number } }
    | undefined;
  return (
    e?.name === 'NotFound' ||
    e?.name === 'NoSuchKey' ||
    e?.$metadata?.httpStatusCode === 404
  );
}

/** Whether a listed key gets the same object back when it is read. */
function isReadableKey(key: string): boolean {
  try {
    return normalizeKey(key) === key;
  } catch {
    return false;
  }
}

/** Fails a stream with `ObjectTooLargeError` once it passes `maxBytes`. */
function limitBytes(maxBytes: number | undefined): Transform {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seen += chunk.length;
      if (maxBytes !== undefined && seen > maxBytes) {
        callback(
          new ObjectTooLargeError(`Object is over the ${maxBytes} byte limit`),
        );
        return;
      }
      callback(null, chunk);
    },
  });
}

class BucketHandle implements S3Bucket {
  constructor(
    private readonly settings: S3BucketConfig,
    private readonly client: S3ClientLike,
    readonly prefix: string,
  ) {}

  get name(): string {
    return this.settings.name;
  }

  withPrefix(prefix: string): S3Bucket {
    return new BucketHandle(
      this.settings,
      this.client,
      `${this.prefix}${normalizePrefix(prefix)}`,
    );
  }

  async put(
    key: string,
    body: Buffer | Readable,
    options: S3PutOptions,
  ): Promise<S3ObjectInfo> {
    const { maxBytes, allowedContentTypes } = this.settings;
    if (!options.contentType?.trim()) {
      throw new InputError('A content type is required to store an object');
    }
    if (!isAllowedContentType(allowedContentTypes, options.contentType)) {
      throw new InputError(
        `Content type '${options.contentType}' is not allowed in bucket ${this.name}`,
      );
    }
    const { ifMatch } = options;
    if (ifMatch !== undefined && !Buffer.isBuffer(body)) {
      throw new InputError('With ifMatch, the body has to be a Buffer');
    }
    const fullKey = this.fullKey(key);
    let data: Buffer | Readable;
    if (Buffer.isBuffer(body)) {
      if (maxBytes !== undefined && body.length > maxBytes) {
        throw new ObjectTooLargeError(
          `Object is over the ${maxBytes} byte limit`,
        );
      }
      data = body;
    } else {
      // The limiter fails, and so fails the upload, past maxBytes.
      data = pipeline(body, limitBytes(maxBytes), () => {});
    }
    const conflict = () =>
      new ConflictError(`Object ${key} in bucket ${this.name} has changed`);
    // S3 checks this too, but not every service that is like S3 does.
    if (
      ifMatch !== undefined &&
      ((await this.head(key))?.etag ?? null) !== ifMatch
    ) {
      throw conflict();
    }
    const input = {
      bucket: this.name,
      key: fullKey,
      body: data,
      contentType: options.contentType,
      ...(options.cacheControl ? { cacheControl: options.cacheControl } : {}),
      ...(options.metadata ? { metadata: options.metadata } : {}),
      ...(ifMatch === undefined ? {} : { ifMatch }),
    };
    try {
      await this.client.putObject(input);
    } catch (error) {
      // 409 is for another write at the same moment, and 404 for a deleted object.
      const status = (error as { $metadata?: { httpStatusCode?: number } })
        .$metadata?.httpStatusCode;
      throw ifMatch !== undefined && [404, 409, 412].includes(status ?? 0)
        ? conflict()
        : error;
    }
    const info = await this.head(key);
    if (!info) {
      throw new Error(`Object ${key} is missing right after it was written`);
    }
    return info;
  }

  async head(key: string): Promise<S3ObjectInfo | undefined> {
    const fullKey = this.fullKey(key);
    try {
      const head = await this.client.headObject({
        bucket: this.name,
        key: fullKey,
      });
      return this.toInfo(fullKey, head);
    } catch (error) {
      if (isNotFound(error)) {
        return undefined;
      }
      throw error;
    }
  }

  async download(key: string): Promise<Buffer> {
    const stream = await this.read(key);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async read(key: string, options?: S3ReadOptions): Promise<Readable> {
    const { range } = options ?? {};
    try {
      return await this.client.getObject({
        bucket: this.name,
        key: this.fullKey(key),
        ...(range ? { range } : {}),
      });
    } catch (error) {
      throw isNotFound(error)
        ? new NotFoundError(`Object ${key} not found in bucket ${this.name}`)
        : error;
    }
  }

  async signedReadUrl(
    key: string,
    options: S3SignedReadUrlOptions,
  ): Promise<string> {
    return this.client.signGetObject({
      bucket: this.name,
      key: this.fullKey(key),
      expiresIn: options.expiresIn,
      ...signedReadHeaders(options),
    });
  }

  async delete(key: string): Promise<void> {
    await this.client.deleteObject({
      bucket: this.name,
      key: this.fullKey(key),
    });
  }

  async list(options: S3ListOptions = {}): Promise<S3ListResult> {
    const folder = normalizePrefix(options.prefix ?? '');
    const out = await this.client.listObjects({
      bucket: this.name,
      prefix: `${this.prefix}${folder}`,
      ...(options.recursive ? {} : { delimiter: '/' }),
      ...(options.maxResults ? { maxKeys: options.maxResults } : {}),
      ...(options.pageToken ? { continuationToken: options.pageToken } : {}),
    });
    return {
      objects: out.objects
        // A "folder" placeholder object is not content.
        .filter(o => !o.key.endsWith('/'))
        .map(o => ({
          key: o.key.slice(this.prefix.length),
          size: o.size,
          etag: o.etag ?? '',
          updated: o.lastModified ?? new Date(0),
        }))
        .filter(info => !options.recursive || isReadableKey(info.key)),
      prefixes: out.prefixes.map(p => p.slice(this.prefix.length)),
      ...(out.nextContinuationToken
        ? { nextPageToken: out.nextContinuationToken }
        : {}),
    };
  }

  private fullKey(key: string): string {
    return `${this.prefix}${normalizeKey(key)}`;
  }

  private toInfo(fullKey: string, head: ObjectHead): S3ObjectInfo {
    return {
      key: fullKey.slice(this.prefix.length),
      size: head.size,
      contentType: head.contentType || 'application/octet-stream',
      etag: head.etag ?? '',
      updated: head.lastModified ?? new Date(0),
      ...(head.cacheControl ? { cacheControl: head.cacheControl } : {}),
      metadata: head.metadata ?? {},
    };
  }
}

/** @internal */
export class S3ServiceImpl implements S3Service {
  constructor(
    private readonly buckets: S3BucketConfig[],
    private readonly getClient: (bucket: S3BucketConfig) => S3ClientLike,
  ) {}

  bucket(name: string): S3Bucket {
    const settings = this.buckets.find(b => b.name === name);
    if (!settings) {
      throw new NotFoundError(`Bucket ${name} is not configured in s3.buckets`);
    }
    return new BucketHandle(
      settings,
      this.getClient(settings),
      settings.prefix,
    );
  }

  listBuckets(): string[] {
    return this.buckets.map(b => b.name);
  }
}

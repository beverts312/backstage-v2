import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { PassThrough, Readable, Transform, pipeline } from 'stream';
import { promisify } from 'util';
import { GcsBucketConfig, isAllowedContentType } from './config';
import { ObjectTooLargeError } from './errors';
import { normalizeKey, normalizePrefix } from './keys';
import { signedReadHeaders } from './signedUrls';
import {
  GcsBucket,
  GcsDeleteOptions,
  GcsListOptions,
  GcsListResult,
  GcsObjectInfo,
  GcsPutOptions,
  GcsReadOptions,
  GcsService,
  GcsSignedReadUrlOptions,
  StorageBucketLike,
  StorageFileLike,
  StorageLike,
} from './types';

const pipelineAsync = promisify(pipeline);

function isNotFound(error: unknown): boolean {
  return (error as { code?: number } | undefined)?.code === 404;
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

/** @internal */
export class BucketHandle implements GcsBucket {
  constructor(
    private readonly settings: GcsBucketConfig,
    private readonly bucket: StorageBucketLike,
    readonly prefix: string,
  ) {}

  get name(): string {
    return this.settings.name;
  }

  withPrefix(prefix: string): GcsBucket {
    return new BucketHandle(
      this.settings,
      this.bucket,
      `${this.prefix}${normalizePrefix(prefix)}`,
    );
  }

  async put(
    key: string,
    body: Buffer | Readable,
    options: GcsPutOptions,
  ): Promise<GcsObjectInfo> {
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
    const file = this.file(key);
    const writeOptions = {
      resumable: false,
      contentType: options.contentType,
      metadata: {
        ...(options.cacheControl ? { cacheControl: options.cacheControl } : {}),
        ...(options.metadata ? { metadata: options.metadata } : {}),
      },
      ...(ifMatch === undefined
        ? {}
        : { preconditionOpts: { ifGenerationMatch: ifMatch ?? 0 } }),
    };
    if (
      Buffer.isBuffer(body) &&
      maxBytes !== undefined &&
      body.length > maxBytes
    ) {
      throw new ObjectTooLargeError(
        `Object is over the ${maxBytes} byte limit`,
      );
    }
    try {
      if (Buffer.isBuffer(body)) {
        await file.save(body, writeOptions);
      } else {
        await pipelineAsync(
          body,
          limitBytes(maxBytes),
          file.createWriteStream(writeOptions),
        );
      }
    } catch (error) {
      throw ifMatch !== undefined && (error as { code?: number }).code === 412
        ? new ConflictError(`Object ${key} in bucket ${this.name} has changed`)
        : error;
    }
    const info = await this.head(key);
    if (!info) {
      throw new Error(`Object ${key} is missing right after it was written`);
    }
    return info;
  }

  async head(key: string): Promise<GcsObjectInfo | undefined> {
    const file = this.file(key);
    try {
      const [metadata] = await file.getMetadata();
      return this.toInfo(metadata);
    } catch (error) {
      if (isNotFound(error)) {
        return undefined;
      }
      throw error;
    }
  }

  async download(key: string): Promise<Buffer> {
    try {
      const [data] = await this.file(key).download();
      return data;
    } catch (error) {
      throw this.mapError(error, key);
    }
  }

  async read(key: string, options?: GcsReadOptions): Promise<Readable> {
    const { range } = options ?? {};
    const source = this.file(key).createReadStream({
      ...(range ? { start: range.start, end: range.end } : {}),
      // Checksums only cover whole objects.
      validation: range ? false : undefined,
    });
    // Hand out our own stream so a 404 surfaces as a NotFoundError.
    const out = new PassThrough();
    source.on('error', error =>
      out.destroy(this.mapError(error, key) as Error),
    );
    out.on('close', () => source.destroy());
    source.pipe(out);
    return out;
  }

  async signedReadUrl(
    key: string,
    options: GcsSignedReadUrlOptions,
  ): Promise<string> {
    const file = this.file(key);
    const { contentType, contentDisposition } = signedReadHeaders(options);
    const now = Date.now();
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      accessibleAt: now,
      expires: now + options.expiresIn * 1000,
      ...(contentType ? { responseType: contentType } : {}),
      ...(contentDisposition
        ? { responseDisposition: contentDisposition }
        : {}),
    });
    return url;
  }

  async delete(key: string, options: GcsDeleteOptions = {}): Promise<void> {
    const { ifMatch } = options;
    if (ifMatch === undefined) {
      await this.file(key).delete({ ignoreNotFound: true });
      return;
    }
    try {
      await this.file(key).delete({ ifGenerationMatch: ifMatch });
    } catch (error) {
      throw [404, 412].includes((error as { code?: number }).code ?? 0)
        ? new ConflictError(`Object ${key} in bucket ${this.name} has changed`)
        : error;
    }
  }

  async list(options: GcsListOptions = {}): Promise<GcsListResult> {
    const folder = normalizePrefix(options.prefix ?? '');
    const [files, next, response] = await this.bucket.getFiles({
      prefix: `${this.prefix}${folder}`,
      ...(options.recursive ? {} : { delimiter: '/' }),
      autoPaginate: false,
      ...(options.maxResults ? { maxResults: options.maxResults } : {}),
      ...(options.pageToken ? { pageToken: options.pageToken } : {}),
    });
    return {
      objects: files
        .filter(file => file.metadata)
        .map(file => this.toInfo(file.metadata!))
        // A "folder" placeholder object is not content.
        .filter(info => !info.key.endsWith('/'))
        .filter(info => !options.recursive || isReadableKey(info.key)),
      prefixes: (response?.prefixes ?? []).map(p =>
        p.slice(this.prefix.length),
      ),
      ...(next?.pageToken ? { nextPageToken: next.pageToken } : {}),
    };
  }

  private file(key: string): StorageFileLike {
    return this.bucket.file(`${this.prefix}${normalizeKey(key)}`);
  }

  private mapError(error: unknown, key: string): unknown {
    return isNotFound(error)
      ? new NotFoundError(`Object ${key} not found in bucket ${this.name}`)
      : error;
  }

  private toInfo(metadata: Record<string, unknown>): GcsObjectInfo {
    const name = String(metadata.name ?? '');
    return {
      key: name.slice(this.prefix.length),
      size: Number(metadata.size ?? 0),
      contentType: String(metadata.contentType ?? 'application/octet-stream'),
      etag: String(metadata.generation ?? metadata.etag ?? ''),
      updated: new Date(String(metadata.updated ?? 0)),
      ...(metadata.cacheControl
        ? { cacheControl: String(metadata.cacheControl) }
        : {}),
      metadata: (metadata.metadata as Record<string, string>) ?? {},
    };
  }
}

/** @internal */
export class GcsServiceImpl implements GcsService {
  constructor(
    private readonly buckets: GcsBucketConfig[],
    private readonly getStorage: () => StorageLike,
  ) {}

  bucket(name: string): GcsBucket {
    const settings = this.buckets.find(b => b.name === name);
    if (!settings) {
      throw new NotFoundError(
        `Bucket ${name} is not configured in gcs.buckets`,
      );
    }
    return new BucketHandle(
      settings,
      this.getStorage().bucket(name),
      settings.prefix,
    );
  }

  listBuckets(): string[] {
    return this.buckets.map(b => b.name);
  }
}

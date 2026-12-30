import { GcsBucket } from '@beverts312/backstage-plugin-gcs-node';
import { S3Bucket } from '@beverts312/backstage-plugin-s3-node';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import { checkPath, Lock } from '@beverts312/backstage-plugin-storage-node';
import { Readable } from 'stream';
import {
  MediaFileInfo,
  MediaListOptions,
  MediaListResult,
  MediaPutOptions,
  MediaReadOptions,
  MediaSignedReadUrlOptions,
  MediaStore,
} from './types';

function toInfo(object: {
  key: string;
  size: number;
  etag: string;
  updated: Date;
}): MediaFileInfo {
  const { key: path, size, etag, updated } = object;
  return { path, size, etag, updated };
}

/** Waits until there is data, or none to come, so an error comes first. */
async function started(stream: Readable): Promise<Readable> {
  await new Promise<void>((resolve, reject) => {
    const done = (error?: Error) => {
      stream.off('readable', done).off('end', done).off('error', done);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };
    stream.on('readable', done).on('end', done).on('error', done);
  });
  return stream;
}

/** A store in a bucket of S3 or Cloud Storage. */
export class BucketMediaStore implements MediaStore {
  /** For services like S3 that ignore the condition of a write. */
  private readonly lock = new Lock();

  constructor(
    readonly name: string,
    readonly type: 's3' | 'gcs',
    private readonly bucket: S3Bucket | GcsBucket,
    readonly isPublic: boolean = false,
  ) {}

  async head(path: string): Promise<MediaFileInfo | undefined> {
    checkPath(path);
    const object = await this.bucket.head(path);
    return object && toInfo(object);
  }

  async read(path: string, options?: MediaReadOptions): Promise<Readable> {
    checkPath(path);
    // In Cloud Storage, only the stream says that there is no such object.
    return started(await this.bucket.read(path, options));
  }

  async list(options: MediaListOptions = {}): Promise<MediaListResult> {
    const { folder, ...rest } = options;
    if (folder !== undefined) {
      checkPath(folder);
    }
    const page = await this.bucket.list({ prefix: folder, ...rest });
    return {
      files: page.objects.filter(o => isUsableKey(o.key)).map(toInfo),
      folders: page.prefixes.map(p => p.slice(0, -1)).filter(isUsableKey),
      ...(page.nextPageToken ? { nextPageToken: page.nextPageToken } : {}),
    };
  }

  async put(
    path: string,
    body: Buffer | Readable,
    options: MediaPutOptions,
  ): Promise<MediaFileInfo> {
    checkPath(path);
    return this.lock.run(path, async () =>
      toInfo(await this.bucket.put(path, body, options)),
    );
  }

  async checkWritable(): Promise<void> {}

  async signedReadUrl(
    path: string,
    options: MediaSignedReadUrlOptions,
  ): Promise<string> {
    checkPath(path);
    return this.bucket.signedReadUrl(path, options);
  }
}

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'stream';
import { S3ClientLike } from './types';

const unquote = (etag: string | undefined) => etag?.replace(/^"|"$/g, '');

/** `S3ClientLike` on top of the AWS SDK. @internal */
export class AwsS3Client implements S3ClientLike {
  constructor(private readonly client: S3Client) {}

  async putObject(input: Parameters<S3ClientLike['putObject']>[0]) {
    const params = {
      Bucket: input.bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      ...(input.cacheControl ? { CacheControl: input.cacheControl } : {}),
      ...(input.metadata ? { Metadata: input.metadata } : {}),
    };
    if (Buffer.isBuffer(input.body)) {
      const { ifMatch } = input;
      await this.client.send(
        new PutObjectCommand({
          ...params,
          ...(ifMatch === null ? { IfNoneMatch: '*' } : {}),
          ...(ifMatch ? { IfMatch: `"${ifMatch}"` } : {}),
        }),
      );
      return;
    }
    // A stream has no known length, so it goes up in parts. A failed stream
    // aborts the upload and leaves no object behind.
    await new Upload({ client: this.client, params }).done();
  }

  async headObject(input: { bucket: string; key: string }) {
    const out = await this.client.send(
      new HeadObjectCommand({ Bucket: input.bucket, Key: input.key }),
    );
    return {
      size: out.ContentLength ?? 0,
      contentType: out.ContentType,
      etag: unquote(out.ETag),
      lastModified: out.LastModified,
      cacheControl: out.CacheControl,
      metadata: out.Metadata,
    };
  }

  async getObject(input: Parameters<S3ClientLike['getObject']>[0]) {
    const { range } = input;
    const out = await this.client.send(
      new GetObjectCommand({
        Bucket: input.bucket,
        Key: input.key,
        ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
      }),
    );
    return out.Body as Readable;
  }

  async signGetObject(input: Parameters<S3ClientLike['signGetObject']>[0]) {
    const { contentType, contentDisposition } = input;
    return getSignedUrl(
      // The packages can each have a copy of the class S3Client extends. Its private
      // fields then make the types differ, though they are the same.
      this.client as any,
      new GetObjectCommand({
        Bucket: input.bucket,
        Key: input.key,
        ...(contentType ? { ResponseContentType: contentType } : {}),
        ...(contentDisposition
          ? { ResponseContentDisposition: contentDisposition }
          : {}),
      }),
      { expiresIn: input.expiresIn },
    );
  }

  async deleteObject(input: { bucket: string; key: string }) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: input.bucket, Key: input.key }),
    );
  }

  async listObjects(input: Parameters<S3ClientLike['listObjects']>[0]) {
    const out = await this.client.send(
      new ListObjectsV2Command({
        Bucket: input.bucket,
        Prefix: input.prefix,
        ...(input.delimiter ? { Delimiter: input.delimiter } : {}),
        ...(input.maxKeys ? { MaxKeys: input.maxKeys } : {}),
        ...(input.continuationToken
          ? { ContinuationToken: input.continuationToken }
          : {}),
      }),
    );
    return {
      objects: (out.Contents ?? []).map(o => ({
        key: o.Key ?? '',
        size: o.Size ?? 0,
        etag: unquote(o.ETag),
        lastModified: o.LastModified,
      })),
      prefixes: (out.CommonPrefixes ?? []).flatMap(p =>
        p.Prefix ? [p.Prefix] : [],
      ),
      ...(out.NextContinuationToken
        ? { nextContinuationToken: out.NextContinuationToken }
        : {}),
    };
  }
}

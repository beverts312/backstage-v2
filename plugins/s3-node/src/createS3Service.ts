import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { S3Client, S3ClientConfig } from '@aws-sdk/client-s3';
import { AwsS3Client } from './AwsS3Client';
import { readS3Config } from './config';
import { readS3Credentials } from './credentials';
import { InMemoryS3Client } from './InMemoryS3Client';
import { BucketHandle, S3ServiceImpl } from './S3ServiceImpl';
import { S3Bucket, S3ClientLike, S3Service } from './types';

/**
 * Creates the service for the buckets in `s3.buckets`. Buckets with the same
 * settings share an S3 client, which is made on first use. It has the bucket's own
 * `credentials`, or else the AWS SDK's default ones.
 *
 * @public
 */
export function createS3Service(options: {
  config: Config;
  logger?: LoggerService;
}): S3Service {
  const { buckets, region, endpoint, forcePathStyle } = readS3Config(
    options.config,
  );
  options.logger?.info(
    buckets.length
      ? `S3 buckets enabled: ${buckets.map(b => b.name).join(', ')}`
      : 'No S3 buckets are configured in s3.buckets',
  );
  const credentials = readS3Credentials(options.config);
  const clients = new Map<string, S3ClientLike>();
  return new S3ServiceImpl(buckets, bucket => {
    const ownCredentials = credentials.get(bucket.name);
    const settings = {
      region: bucket.region ?? region,
      endpoint: bucket.endpoint ?? endpoint,
      forcePathStyle: bucket.forcePathStyle ?? forcePathStyle,
    };
    const id = JSON.stringify([settings, ownCredentials && bucket.name]);
    let client = clients.get(id);
    if (!client) {
      client = new AwsS3Client(
        new S3Client({
          ...(settings.region ? { region: settings.region } : {}),
          ...(settings.endpoint ? { endpoint: settings.endpoint } : {}),
          forcePathStyle: settings.forcePathStyle,
          ...(ownCredentials ? { credentials: ownCredentials } : {}),
        }),
      );
      clients.set(id, client);
    }
    return client;
  });
}

/**
 * A bucket that is not in `s3.buckets`, for plugins that find out which bucket to use
 * in another way, and so have to check access to it themselves.
 *
 * @public
 */
export function createS3Bucket(options: {
  name: string;
  region: string;
  credentials: S3ClientConfig['credentials'];
  /** The AWS account that must own the bucket. S3 refuses it otherwise. */
  expectedBucketOwner?: string;
  /** The largest object a write may create, in bytes. */
  maxBytes?: number;
}): S3Bucket {
  const { name, region, credentials, expectedBucketOwner, maxBytes } = options;
  const client = new S3Client({
    region,
    credentials,
    // The region may be missing or wrong where the name comes from.
    followRegionRedirects: true,
  });
  return new BucketHandle(
    {
      name,
      prefix: '',
      http: 'none',
      ...(maxBytes !== undefined ? { maxBytes } : {}),
    },
    new AwsS3Client(client, { expectedBucketOwner }),
    '',
  );
}

/**
 * A service that keeps objects in memory, for tests. It follows the same
 * rules as the real one: buckets, prefixes, limits and key checks.
 *
 * @public
 */
export function createInMemoryS3Service(options: {
  config: Config;
}): S3Service {
  const { buckets } = readS3Config(options.config);
  const client = new InMemoryS3Client();
  return new S3ServiceImpl(buckets, () => client);
}

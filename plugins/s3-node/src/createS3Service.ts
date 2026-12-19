import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { S3Client } from '@aws-sdk/client-s3';
import { AwsS3Client } from './AwsS3Client';
import { readS3Config } from './config';
import { InMemoryS3Client } from './InMemoryS3Client';
import { S3ServiceImpl } from './S3ServiceImpl';
import { S3ClientLike, S3Service } from './types';

/**
 * Creates the service for the buckets in `s3.buckets`. An S3 client is made
 * for each region on first use, with the AWS SDK's default credentials.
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
  const clients = new Map<string, S3ClientLike>();
  return new S3ServiceImpl(buckets, bucket => {
    const bucketRegion = bucket.region ?? region;
    const id = bucketRegion ?? '';
    if (!clients.has(id)) {
      clients.set(
        id,
        new AwsS3Client(
          new S3Client({
            ...(bucketRegion ? { region: bucketRegion } : {}),
            ...(endpoint ? { endpoint } : {}),
            forcePathStyle,
          }),
        ),
      );
    }
    return clients.get(id)!;
  });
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

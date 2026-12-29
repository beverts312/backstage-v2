import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** An access key for one bucket. */
export interface S3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

/**
 * Reads the `credentials` in `s3.buckets`, by bucket name. A bucket without them
 * uses the AWS SDK's default chain. Kept apart from `readS3Config`, whose result
 * is passed around.
 */
export function readS3Credentials(config: Config): Map<string, S3Credentials> {
  const result = new Map<string, S3Credentials>();
  const buckets = config.getOptionalConfigArray('s3.buckets') ?? [];
  buckets.forEach((bucket, index) => {
    if (!bucket.has('credentials')) {
      return;
    }
    const read = (key: 'accessKeyId' | 'secretAccessKey') => {
      // Says what is wrong without quoting the value.
      let value: unknown;
      try {
        value = bucket.getOptional(`credentials.${key}`);
      } catch {
        value = undefined;
      }
      if (typeof value !== 'string' || !value.trim()) {
        throw new InputError(
          `Invalid config at s3.buckets[${index}].credentials.${key}: it must be set, and a string`,
        );
      }
      return value.trim();
    };
    result.set(bucket.getString('name').trim(), {
      accessKeyId: read('accessKeyId'),
      secretAccessKey: read('secretAccessKey'),
    });
  });
  return result;
}

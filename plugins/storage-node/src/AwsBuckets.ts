import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import {
  fromNodeProviderChain,
  fromTemporaryCredentials,
} from '@aws-sdk/credential-providers';
import { InputError } from '@backstage/errors';
import { createS3Bucket, S3Bucket } from '@beverts312/backstage-plugin-s3-node';
import { AwsSettings } from './config';
import { StorageBucketTarget } from './types';

/**
 * What a session in another account may do, however much the assumed role allows: use
 * the objects of one bucket.
 */
export function bucketPolicy(partition: string, bucket: string) {
  const arn = `arn:${partition}:s3:::${bucket}`;
  return {
    Version: '2012-10-17',
    Statement: [
      { Effect: 'Allow', Action: ['s3:ListBucket'], Resource: arn },
      {
        Effect: 'Allow',
        Action: [
          's3:AbortMultipartUpload',
          's3:DeleteObject',
          's3:GetObject',
          's3:PutObject',
        ],
        Resource: `${arn}/*`,
      },
      {
        // For buckets that are encrypted with a key of the customer.
        Effect: 'Allow',
        Action: ['kms:Decrypt', 'kms:GenerateDataKey'],
        Resource: '*',
        Condition: { StringLike: { 'kms:ViaService': 's3.*.amazonaws.com*' } },
      },
    ],
  };
}

/** Gets into the S3 buckets of every account in which the role can be assumed. */
export class AwsBuckets {
  private readonly credentials;
  private readonly buckets = new Map<string, S3Bucket>();
  private identity?: Promise<{ accountId: string; partition: string }>;

  constructor(
    private readonly settings: AwsSettings,
    private readonly maxBytes: number,
  ) {
    this.credentials = settings.credentials ?? fromNodeProviderChain();
  }

  async connect(target: StorageBucketTarget): Promise<S3Bucket> {
    const { bucket: name, accountId } = target;
    if (!accountId || !/^\d{12}$/.test(accountId)) {
      throw new InputError('The ID of the AWS account of the bucket is needed');
    }
    const region = target.region ?? this.settings.region;
    const id = [accountId, region, name].join('/');
    let bucket = this.buckets.get(id);
    if (!bucket) {
      const own = await this.caller();
      bucket = createS3Bucket({
        name,
        region,
        credentials:
          own.accountId === accountId
            ? this.credentials
            : this.assumeRole(own.partition, accountId, name),
        expectedBucketOwner: accountId,
        maxBytes: this.maxBytes,
      });
      this.buckets.set(id, bucket);
    }
    return bucket;
  }

  /** The S3 client asks for these when it needs them, and again before they expire. */
  private assumeRole(partition: string, accountId: string, bucket: string) {
    return fromTemporaryCredentials({
      masterCredentials: this.credentials,
      params: {
        RoleArn: `arn:${partition}:iam::${accountId}:role/${this.settings.role}`,
        RoleSessionName: 'backstage-storage',
        Policy: JSON.stringify(bucketPolicy(partition, bucket)),
      },
      clientConfig: { region: this.settings.region },
    });
  }

  /** The account that the backend's own credentials are for. */
  private async caller() {
    this.identity ??= new STSClient({
      region: this.settings.region,
      credentials: this.credentials,
    })
      .send(new GetCallerIdentityCommand({}))
      .then(({ Account, Arn }) => ({
        accountId: Account!,
        partition: Arn?.split(':')[1] ?? 'aws',
      }));
    try {
      return await this.identity;
    } catch (error) {
      this.identity = undefined; // so the next request tries again
      throw error;
    }
  }
}

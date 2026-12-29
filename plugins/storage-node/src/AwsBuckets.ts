import { CloudWatchClient } from '@aws-sdk/client-cloudwatch';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import {
  fromNodeProviderChain,
  fromTemporaryCredentials,
} from '@aws-sdk/credential-providers';
import { InputError } from '@backstage/errors';
import { createS3Bucket, S3Bucket } from '@beverts312/backstage-plugin-s3-node';
import { getAwsSizes } from './awsUsage';
import { AwsSettings } from './config';
import { StorageBucketTarget } from './types';
import { ReportedSize } from './usage';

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

/** What a session to get the sizes of buckets may do. It can't be limited to some. */
const METRICS_POLICY = {
  Version: '2012-10-17',
  Statement: [
    { Effect: 'Allow', Action: ['cloudwatch:GetMetricData'], Resource: '*' },
  ],
};

/** Gets into the S3 buckets of every account in which the role can be assumed. */
export class AwsBuckets {
  private readonly credentials;
  private readonly buckets = new Map<string, S3Bucket>();
  private readonly metrics = new Map<string, CloudWatchClient>();
  private identity?: Promise<{ accountId: string; partition: string }>;

  constructor(
    private readonly settings: AwsSettings,
    private readonly maxBytes: number,
  ) {
    this.credentials = settings.credentials ?? fromNodeProviderChain();
  }

  async connect(target: StorageBucketTarget): Promise<S3Bucket> {
    const { name, accountId, region } = this.locate(target);
    const id = [accountId, region, name].join('/');
    let bucket = this.buckets.get(id);
    if (!bucket) {
      bucket = createS3Bucket({
        name,
        region,
        credentials: await this.credentialsFor(accountId, partition =>
          bucketPolicy(partition, name),
        ),
        expectedBucketOwner: accountId,
        maxBytes: this.maxBytes,
      });
      this.buckets.set(id, bucket);
    }
    return bucket;
  }

  /** The sizes that CloudWatch has for a bucket, and the region it looked in. */
  async getSizes(
    target: StorageBucketTarget,
  ): Promise<{ region: string; sizes: ReportedSize[] }> {
    const { name, accountId, region } = this.locate(target);
    const id = [accountId, region].join('/');
    let client = this.metrics.get(id);
    if (!client) {
      client = new CloudWatchClient({
        region,
        credentials: await this.credentialsFor(accountId, () => METRICS_POLICY),
      });
      this.metrics.set(id, client);
    }
    return { region, sizes: await getAwsSizes(client, name) };
  }

  private locate({ bucket: name, accountId, region }: StorageBucketTarget) {
    if (!accountId || !/^\d{12}$/.test(accountId)) {
      throw new InputError('The ID of the AWS account of the bucket is needed');
    }
    return { name, accountId, region: region ?? this.settings.region };
  }

  /** Its own credentials, or in another account those of a role with this policy. */
  private async credentialsFor(
    accountId: string,
    policy: (partition: string) => object,
  ) {
    const own = await this.caller();
    return own.accountId === accountId
      ? this.credentials
      : this.assumeRole(own.partition, accountId, policy(own.partition));
  }

  /** A client asks for these when it needs them, and again before they expire. */
  private assumeRole(partition: string, accountId: string, policy: object) {
    return fromTemporaryCredentials({
      masterCredentials: this.credentials,
      params: {
        RoleArn: `arn:${partition}:iam::${accountId}:role/${this.settings.role}`,
        RoleSessionName: 'backstage-storage',
        Policy: JSON.stringify(policy),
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

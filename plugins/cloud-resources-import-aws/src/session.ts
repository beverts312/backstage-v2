import {
  fromNodeProviderChain,
  fromTemporaryCredentials,
} from '@aws-sdk/credential-providers';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import { NodeHttpHandler } from '@smithy/node-http-handler';

const MAX_ATTEMPTS = 8;
const REFRESH_BEFORE_MS = 5 * 60_000;

/** What every AWS client takes. */
export interface ClientConfig {
  region: string;
  credentials: AwsCredentials;
  maxAttempts: number;
  requestHandler: NodeHttpHandler;
}

/** Gets credentials, as AWS SDK clients take them. */
export type AwsCredentials = () => Promise<{
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  expiration?: Date;
}>;

/**
 * Everything the provider calls. Sessions in other accounts are limited to
 * this, however much the assumed role allows. It is also the policy to give a
 * role made for the importer.
 *
 * @public
 */
export const READ_ONLY_POLICY = {
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Action: [
        'acm:DescribeCertificate',
        'acm:ListCertificates',
        'apprunner:DescribeService',
        'apprunner:ListServices',
        'cloudfront:ListDistributions',
        'dynamodb:DescribeTable',
        'dynamodb:ListTables',
        'ec2:DescribeInstances',
        'ec2:DescribeInternetGateways',
        'ec2:DescribeNatGateways',
        'ec2:DescribeRegions',
        'ec2:DescribeSecurityGroups',
        'ec2:DescribeSubnets',
        'ec2:DescribeTransitGateway*',
        'ec2:DescribeVpcEndpoint*',
        'ec2:DescribeVpcPeeringConnections',
        'ec2:DescribeVpcs',
        'ec2:DescribeVpnGateways',
        'ecr:DescribeRepositories',
        'ecs:Describe*',
        'ecs:List*',
        'eks:DescribeCluster',
        'eks:ListClusters',
        'elasticache:Describe*',
        'elasticfilesystem:Describe*',
        'elasticloadbalancing:Describe*',
        'fsx:DescribeFileSystems',
        'iam:ListRoles',
        'kafka:ListClustersV2',
        'kafka:ListTopics',
        // MSK asks for these to list topics. They can't read messages.
        'kafka-cluster:Connect',
        'kafka-cluster:DescribeTopic',
        'kinesis:DescribeStreamSummary',
        'kinesis:ListStreams',
        'kms:DescribeKey',
        'kms:GetKeyRotationStatus',
        'kms:ListAliases',
        'kms:ListKeys',
        'lambda:ListEventSourceMappings',
        'lambda:ListFunctions',
        'network-firewall:DescribeFirewall',
        'network-firewall:ListFirewall*',
        'rds:DescribeDBClusters',
        'rds:DescribeDBInstances',
        'redshift:DescribeClusters',
        'redshift-serverless:ListNamespaces',
        'redshift-serverless:ListWorkgroups',
        'route53:GetHostedZone',
        'route53:ListHostedZones',
        'route53:ListResourceRecordSets',
        's3:GetBucketPublicAccessBlock',
        's3:GetBucketTagging',
        's3:GetBucketVersioning',
        's3:GetEncryptionConfiguration',
        's3:ListAllMyBuckets',
        'secretsmanager:ListSecrets',
        'sns:ListSubscriptions',
        'sns:ListTopics',
        'sqs:GetQueueAttributes',
        'sqs:ListQueues',
        'tag:GetResources',
      ],
      Resource: '*',
    },
    {
      // API Gateway has one action for all reads, and its API keys are
      // readable too, so this names what may be read.
      Effect: 'Allow',
      Action: ['apigateway:GET'],
      Resource: ['restapis', 'apis', 'domainnames', 'vpclinks'].map(
        path => `arn:*:apigateway:*::/${path}*`,
      ),
    },
  ],
};

/** Where a scan runs. */
export interface Session {
  accountId: string;
  /** `aws`, `aws-cn` or `aws-us-gov`. */
  partition: string;
  /** Prefixes entity names. */
  alias: string;
  config(region: string): ClientConfig;
}

/**
 * Shares credentials between clients. Without it each client gets its own, and
 * SSO and STS refuse that many requests.
 */
function memoize(get: AwsCredentials): AwsCredentials {
  let current: ReturnType<AwsCredentials> | undefined;
  let expiresAt = Infinity;
  return async () => {
    if (!current || Date.now() > expiresAt - REFRESH_BEFORE_MS) {
      const next = get();
      current = next;
      expiresAt = Infinity;
      try {
        expiresAt = (await next).expiration?.getTime() ?? Infinity;
      } catch (e) {
        if (current === next) current = undefined; // so the next call retries
        throw e;
      }
    }
    return current;
  };
}

/** The credentials the importer started with, and roles assumed from them. */
export class Sessions {
  private readonly assumed = new Map<string, AwsCredentials>();
  private identity?: Promise<{ accountId: string; partition: string }>;

  private readonly credentials: AwsCredentials;
  /** One pool of connections, as a run makes thousands of clients. */
  private readonly requestHandler = new NodeHttpHandler({
    connectionTimeout: 10_000,
    httpsAgent: { keepAlive: true, maxSockets: 50 },
  });

  constructor(private readonly region: string, credentials?: AwsCredentials) {
    this.credentials = memoize(
      credentials ?? (fromNodeProviderChain() as AwsCredentials),
    );
  }

  /** For the importer's own account. */
  baseConfig(region = this.region): ClientConfig {
    return this.config(region, this.credentials);
  }

  private config(region: string, credentials: AwsCredentials): ClientConfig {
    return {
      region,
      credentials,
      maxAttempts: MAX_ATTEMPTS,
      requestHandler: this.requestHandler,
    };
  }

  /** The account the importer's own credentials are for. */
  async caller(): Promise<{ accountId: string; partition: string }> {
    this.identity ??= new STSClient(this.baseConfig())
      .send(new GetCallerIdentityCommand({}))
      .then(({ Account, Arn }) => ({
        accountId: Account!,
        partition: Arn?.split(':')[1] ?? 'aws',
      }));
    return this.identity;
  }

  /** A session in an account, through the role unless it is our own. */
  async open(
    accountId: string,
    alias: string,
    roleName: string,
  ): Promise<Session> {
    const own = await this.caller();
    const { partition } = own;
    const base = { accountId, partition, alias };
    if (accountId === own.accountId) {
      return { ...base, config: region => this.baseConfig(region) };
    }
    const RoleArn = `arn:${partition}:iam::${accountId}:role/${roleName}`;
    let credentials = this.assumed.get(RoleArn);
    if (!credentials) {
      credentials = memoize(
        fromTemporaryCredentials({
          masterCredentials: this.credentials,
          params: {
            RoleArn,
            RoleSessionName: 'cloud-resources-import',
            Policy: JSON.stringify(READ_ONLY_POLICY),
          },
          clientConfig: {
            region: this.region,
            maxAttempts: MAX_ATTEMPTS,
            requestHandler: this.requestHandler,
          },
        }) as AwsCredentials,
      );
      this.assumed.set(RoleArn, credentials);
    }
    const assumed = credentials;
    return { ...base, config: region => this.config(region, assumed) };
  }
}

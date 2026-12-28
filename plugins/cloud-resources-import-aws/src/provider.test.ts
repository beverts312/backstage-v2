import {
  ACMClient,
  DescribeCertificateCommand,
  ListCertificatesCommand,
} from '@aws-sdk/client-acm';
import {
  CloudFrontClient,
  ListDistributionsCommand,
} from '@aws-sdk/client-cloudfront';
import {
  DescribeTableCommand,
  DynamoDBClient,
  ListTablesCommand,
} from '@aws-sdk/client-dynamodb';
import {
  DescribeInstancesCommand,
  DescribeRegionsCommand,
  DescribeSubnetsCommand,
  DescribeVpcPeeringConnectionsCommand,
  DescribeVpcsCommand,
  EC2Client,
} from '@aws-sdk/client-ec2';
import { DescribeRepositoriesCommand, ECRClient } from '@aws-sdk/client-ecr';
import { ECSClient } from '@aws-sdk/client-ecs';
import {
  DescribeClusterCommand,
  EKSClient,
  ListClustersCommand,
} from '@aws-sdk/client-eks';
import {
  DescribeLoadBalancersCommand,
  DescribeTargetGroupsCommand,
  DescribeTargetHealthCommand,
  ElasticLoadBalancingV2Client,
} from '@aws-sdk/client-elastic-load-balancing-v2';
import {
  DescribeCacheClustersCommand,
  DescribeReplicationGroupsCommand,
  DescribeServerlessCachesCommand,
  ElastiCacheClient,
} from '@aws-sdk/client-elasticache';
import { IAMClient, ListRolesCommand } from '@aws-sdk/client-iam';
import {
  DescribeKeyCommand,
  GetKeyRotationStatusCommand,
  KMSClient,
  ListAliasesCommand,
  ListKeysCommand,
} from '@aws-sdk/client-kms';
import {
  LambdaClient,
  ListEventSourceMappingsCommand,
  ListFunctionsCommand,
} from '@aws-sdk/client-lambda';
import {
  DescribeOrganizationCommand,
  ListAccountsForParentCommand,
  ListOrganizationalUnitsForParentCommand,
  ListRootsCommand,
  OrganizationsClient,
} from '@aws-sdk/client-organizations';
import {
  DescribeDBClustersCommand,
  DescribeDBInstancesCommand,
  RDSClient,
} from '@aws-sdk/client-rds';
import {
  GetResourcesCommand,
  ResourceGroupsTaggingAPIClient,
} from '@aws-sdk/client-resource-groups-tagging-api';
import {
  GetHostedZoneCommand,
  ListHostedZonesCommand,
  ListResourceRecordSetsCommand,
  Route53Client,
} from '@aws-sdk/client-route-53';
import {
  GetBucketEncryptionCommand,
  GetBucketTaggingCommand,
  GetBucketVersioningCommand,
  GetPublicAccessBlockCommand,
  ListBucketsCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  ListSecretsCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import {
  ListSubscriptionsCommand,
  ListTopicsCommand,
  SNSClient,
} from '@aws-sdk/client-sns';
import {
  GetQueueAttributesCommand,
  ListQueuesCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import {
  fromNodeProviderChain,
  fromTemporaryCredentials,
} from '@aws-sdk/credential-providers';
import {
  DiscoveredResource,
  discoverResources,
  parseImportConfig,
  planImport,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { mockClient } from 'aws-sdk-client-mock';
import { GLOBAL_SCANNERS } from './global';
import { AWS_MAPPINGS } from './mappings';
import { createAwsProvider } from './provider';
import { REGIONAL_SCANNERS } from './regional';
import { READ_ONLY_POLICY } from './session';
import { mapLimit, minorVersion } from './util';

jest.mock('@aws-sdk/credential-providers', () => ({
  fromNodeProviderChain: jest.fn(),
  fromTemporaryCredentials: jest.fn(),
}));

const OWN = '111111111111';
const OTHER = '222222222222';
const REGION = 'us-east-1';
const arn = (service: string, rest: string) =>
  `arn:aws:${service}:${REGION}:${OWN}:${rest}`;
const named = (name: string) => Object.assign(new Error(name), { name });

const sts = mockClient(STSClient);
const organizations = mockClient(OrganizationsClient);
const ec2 = mockClient(EC2Client);
const s3 = mockClient(S3Client);
const route53 = mockClient(Route53Client);
const cloudfront = mockClient(CloudFrontClient);
const iam = mockClient(IAMClient);
const rds = mockClient(RDSClient);
const dynamodb = mockClient(DynamoDBClient);
const elasticache = mockClient(ElastiCacheClient);
const sqs = mockClient(SQSClient);
const sns = mockClient(SNSClient);
const eks = mockClient(EKSClient);
const ecs = mockClient(ECSClient);
const lambda = mockClient(LambdaClient);
const ecr = mockClient(ECRClient);
const acm = mockClient(ACMClient);
const elb = mockClient(ElasticLoadBalancingV2Client);
const secrets = mockClient(SecretsManagerClient);
const kms = mockClient(KMSClient);
const tagging = mockClient(ResourceGroupsTaggingAPIClient);
const mocks = [
  sts,
  organizations,
  ec2,
  s3,
  route53,
  cloudfront,
  iam,
  rds,
  dynamodb,
  elasticache,
  sqs,
  sns,
  eks,
  ecs,
  lambda,
  ecr,
  acm,
  elb,
  secrets,
  kms,
  tagging,
];

const logger = { info: jest.fn(), warn: jest.fn() };
const credentials = async () => ({
  accessKeyId: 'test',
  secretAccessKey: 'test',
});

async function run(source: Record<string, unknown> = {}) {
  const config = parseImportConfig({
    name: 'aws',
    repo: { owner: 'o', name: 'r' },
    defaults: { owner: 'group:default/platform' },
    sources: [{ vendor: 'aws', ...source }],
  });
  const discovery = await discoverResources({
    config,
    providers: [createAwsProvider({ credentials })],
    logger,
  });
  const { failures } = discovery.sources[0];
  // Throws when a field isn't declared or breaks the type's schema.
  const plan = planImport({ config, discovery, files: [] });
  const byId = new Map<string, DiscoveredResource>(
    discovery.resources.map(r => [r.externalId, r]),
  );
  return { byId, failures, plan };
}

/** One account and region, without failures. */
async function scan(types: string[], more: Record<string, unknown> = {}) {
  const result = await run({
    accounts: [{ id: OWN, alias: 'prod' }],
    regions: [REGION],
    types,
    ...more,
  });
  expect(result.failures).toEqual([]);
  return result;
}

const network = {
  Vpcs: [
    {
      VpcId: 'vpc-main',
      OwnerId: OWN,
      Tags: [{ Key: 'Name', Value: 'main' }],
      CidrBlockAssociationSet: [
        { CidrBlock: '10.0.0.0/16', CidrBlockState: { State: 'associated' } },
        { CidrBlock: '10.9.0.0/16', CidrBlockState: { State: 'failed' } },
      ],
    },
    { VpcId: 'vpc-default', OwnerId: OWN, IsDefault: true },
  ],
  Subnets: ['main', 'default'].map(vpc => ({
    SubnetId: `subnet-${vpc}`,
    SubnetArn: arn('ec2', `subnet/subnet-${vpc}`),
    VpcId: `vpc-${vpc}`,
    OwnerId: OWN,
    CidrBlock: '10.0.1.0/24',
    AvailabilityZone: 'us-east-1a',
  })),
} as any;
const VPC = { externalId: arn('ec2', 'vpc/vpc-main') };
const SUBNET = { externalId: arn('ec2', 'subnet/subnet-main') };

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of mocks) {
    mock.reset();
    // An empty account, unless a test says otherwise.
    (mock as typeof sts).onAnyCommand().resolves({});
  }
  sts.on(GetCallerIdentityCommand).resolves({
    Account: OWN,
    Arn: `arn:aws:sts::${OWN}:assumed-role/Admin/me`,
  });
  (fromTemporaryCredentials as jest.Mock).mockReturnValue(credentials);
});

describe('accounts', () => {
  beforeEach(() => {
    organizations
      .on(DescribeOrganizationCommand)
      .resolves({ Organization: { Id: 'o-example' } })
      .on(ListRootsCommand)
      .resolves({ Roots: [{ Id: 'r-root' }] })
      .on(ListAccountsForParentCommand, { ParentId: 'r-root' })
      .resolves({
        Accounts: [
          { Id: OWN, Name: 'Main Account', Status: 'ACTIVE' },
          { Id: '999999999999', Name: 'closed', Status: 'SUSPENDED' },
        ],
      })
      .on(ListAccountsForParentCommand, { ParentId: 'ou-prod' })
      .resolves({ Accounts: [{ Id: OTHER, Name: 'shop', Status: 'ACTIVE' }] })
      .on(ListOrganizationalUnitsForParentCommand, { ParentId: 'r-root' })
      .resolves({ OrganizationalUnits: [{ Id: 'ou-prod', Name: 'Prod' }] });
    ec2
      .on(DescribeRegionsCommand)
      .resolves({ Regions: [{ RegionName: REGION }] });
  });

  it('imports the organization as a tree of accounts', async () => {
    const { byId, plan, failures } = await run({ types: ['account'] });
    expect(failures).toEqual([]);
    expect([...byId.keys()]).toEqual(['o-example', OWN, 'ou-prod', OTHER]);
    expect(byId.get(OWN)?.references).toEqual({
      parent: { externalId: 'o-example' },
    });
    expect(byId.get(OTHER)).toMatchObject({
      name: 'shop',
      spec: { accountId: OTHER },
      references: { parent: { externalId: 'ou-prod' } },
    });
    expect(plan.changes.map(c => c.name).sort()).toEqual([
      'aws-main-account',
      'aws-organization',
      'aws-prod',
      'aws-shop',
    ]);
    expect(plan.warnings).toEqual([]);
  });

  it('assumes a read-only session in the other accounts only', async () => {
    sqs.on(ListQueuesCommand).resolves({});
    const { failures } = await run({ types: ['queue'] });
    expect(failures).toEqual([]);
    expect(sqs.commandCalls(ListQueuesCommand)).toHaveLength(2);
    expect(fromTemporaryCredentials).toHaveBeenCalledTimes(1);
    const { params } = (fromTemporaryCredentials as jest.Mock).mock.calls[0][0];
    expect(params).toMatchObject({
      RoleArn: `arn:aws:iam::${OTHER}:role/OrganizationAccountAccessRole`,
    });
    expect(JSON.parse(params.Policy)).toEqual(READ_ONLY_POLICY);
  });

  it('reports an account it cannot enter, and scans the rest', async () => {
    (fromTemporaryCredentials as jest.Mock).mockReturnValue(async () => {
      throw named('AccessDenied');
    });
    // The mocks don't sign requests, so ask for the credentials like they do.
    sqs.on(ListQueuesCommand).callsFake(async (_input, getClient) => {
      await getClient().config.credentials();
      return {};
    });
    const { failures } = await run({ types: ['queue', 'account'] });
    expect(failures.map(f => f.scope.id)).toEqual([`${OTHER}/${REGION}`]);
  });

  it('scans only its own account outside an organization', async () => {
    organizations
      .on(DescribeOrganizationCommand)
      .rejects(named('AWSOrganizationsNotInUseException'));
    const { byId } = await run({ types: ['account'] });
    expect([...byId.keys()]).toEqual([OWN]);
  });

  it('says what to do when it may not read the organization', async () => {
    organizations
      .on(DescribeOrganizationCommand)
      .rejects(named('AccessDeniedException'));
    const { failures } = await run();
    expect(failures[0].error.message).toMatch(/list the source's "accounts"/);
  });

  it.each([
    [{ accounts: ['123'] }, /12 digit/],
    [{ regions: ['everywhere'] }, /must be a region/],
  ])('rejects %j', async (source, message) => {
    const { failures } = await run(source);
    expect(failures[0].error.message).toMatch(message);
  });
});

it('keeps scanning other regions when one fails', async () => {
  sqs.on(ListQueuesCommand).callsFake(async (_input, getClient) => {
    if ((await getClient().config.region()) === 'eu-west-1') {
      throw named('AccessDenied');
    }
    return {};
  });
  const { failures } = await run({
    accounts: [OWN],
    types: ['queue'],
    regions: [REGION, 'eu-west-1', 'us-west-2'],
  });
  expect(failures.map(f => f.scope.id)).toEqual([`${OWN}/eu-west-1`]);
  expect(sqs.commandCalls(ListQueuesCommand)).toHaveLength(3);
});

it('gets its own credentials once, however many clients there are', async () => {
  const chain = jest.fn(credentials);
  (fromNodeProviderChain as jest.Mock).mockReturnValue(chain);
  const signed = async (_input: unknown, getClient: () => any) => {
    await getClient().config.credentials();
    return {};
  };
  sqs.on(ListQueuesCommand).callsFake(signed);
  sns.on(ListTopicsCommand).callsFake(signed);
  const provider = createAwsProvider();
  const ctx = { logger, types: ['queue' as const, 'topic' as const] };
  const source = {
    vendor: 'aws',
    accounts: [OWN],
    regions: [REGION, 'us-west-2', 'eu-west-1'],
  };
  for (const scope of await provider.scopes(source, ctx)) {
    for await (const _ of provider.discover(source, scope, ctx));
  }
  expect(sqs.commandCalls(ListQueuesCommand)).toHaveLength(3);
  expect(chain).toHaveBeenCalledTimes(1);
});

it('only calls the services it needs', async () => {
  await scan(['queue']);
  expect(s3.calls()).toHaveLength(0);
  expect(kms.calls()).toHaveLength(0);
  expect(ec2.calls()).toHaveLength(0);
});

it('leaves out default VPCs and their subnets unless asked', async () => {
  ec2
    .on(DescribeVpcsCommand)
    .resolves({ Vpcs: network.Vpcs })
    .on(DescribeSubnetsCommand)
    .resolves({ Subnets: network.Subnets })
    .on(DescribeVpcPeeringConnectionsCommand)
    .resolves({
      VpcPeeringConnections: [
        {
          RequesterVpcInfo: { VpcId: 'vpc-main', OwnerId: OWN, Region: REGION },
          AccepterVpcInfo: {
            VpcId: 'vpc-far',
            OwnerId: OTHER,
            Region: 'eu-west-1',
          },
        },
      ],
    });
  const { byId } = await scan(['network', 'subnet']);
  expect([...byId.keys()]).toEqual([VPC.externalId, SUBNET.externalId]);
  expect(byId.get(VPC.externalId)).toMatchObject({
    name: 'main',
    region: REGION,
    accountAlias: 'prod',
    account: { externalId: OWN },
    spec: { cidrBlocks: ['10.0.0.0/16'] },
    references: {
      peers: [{ externalId: `arn:aws:ec2:eu-west-1:${OTHER}:vpc/vpc-far` }],
    },
  });
  expect(byId.get(SUBNET.externalId)).toMatchObject({
    spec: { cidrBlock: '10.0.1.0/24', zone: 'us-east-1a' },
    references: { network: VPC },
  });
  const all = await scan(['network', 'subnet'], { includeDefaultVpcs: true });
  expect(all.byId.size).toBe(4);
});

describe('in a VPC', () => {
  beforeEach(() => {
    ec2
      .on(DescribeVpcsCommand)
      .resolves({ Vpcs: network.Vpcs })
      .on(DescribeSubnetsCommand)
      .resolves({ Subnets: network.Subnets });
  });

  it('imports databases, with a cluster instead of its instances', async () => {
    rds
      .on(DescribeDBClustersCommand)
      .resolves({
        DBClusters: [
          {
            DBClusterArn: arn('rds', 'cluster:orders'),
            DBClusterIdentifier: 'orders',
            Engine: 'aurora-postgresql',
            EngineVersion: '16.4',
            MultiAZ: true,
            Endpoint: 'orders.example',
          },
        ],
      })
      .on(DescribeDBInstancesCommand)
      .resolves({
        DBInstances: [
          {
            DBInstanceArn: arn('rds', 'db:orders-1'),
            DBClusterIdentifier: 'orders',
          },
          {
            DBInstanceArn: arn('rds', 'db:legacy'),
            DBInstanceIdentifier: 'legacy',
            Engine: 'mysql',
            EngineVersion: '8.0.35',
            DBInstanceClass: 'db.t4g.micro',
            Endpoint: { Address: 'legacy.example' },
            DBSubnetGroup: {
              VpcId: 'vpc-main',
              Subnets: [{ SubnetIdentifier: 'subnet-main' }],
            },
          },
        ],
      });
    dynamodb
      .on(ListTablesCommand)
      .resolves({ TableNames: ['carts'] })
      .on(DescribeTableCommand)
      .resolves({ Table: { TableArn: arn('dynamodb', 'table/carts') } });
    const { byId } = await scan(['database']);
    expect([...byId.keys()]).toEqual([
      arn('rds', 'cluster:orders'),
      arn('rds', 'db:legacy'),
      arn('dynamodb', 'table/carts'),
    ]);
    expect(byId.get(arn('rds', 'db:legacy'))).toMatchObject({
      spec: {
        engine: 'mysql',
        engineVersion: '8.0',
        tier: 'db.t4g.micro',
        highAvailability: false,
        endpoint: 'legacy.example',
      },
      references: { network: VPC, subnets: [SUBNET] },
    });
    expect(byId.get(arn('dynamodb', 'table/carts'))?.spec).toEqual({
      engine: 'dynamodb',
    });
  });

  it('imports functions with their triggers, network and role', async () => {
    const Role = `arn:aws:iam::${OWN}:role/worker`;
    const FunctionArn = arn('lambda', 'function:worker');
    lambda
      .on(ListFunctionsCommand)
      .resolves({
        Functions: [
          {
            FunctionArn,
            FunctionName: 'worker',
            Runtime: 'nodejs24.x' as any,
            Role,
            VpcConfig: { VpcId: 'vpc-main', SubnetIds: ['subnet-main'] },
          },
          {
            FunctionArn: arn('lambda', 'function:image'),
            FunctionName: 'image',
            PackageType: 'Image',
            VpcConfig: { VpcId: 'vpc-default', SubnetIds: ['subnet-default'] },
          },
        ],
      })
      .on(ListEventSourceMappingsCommand)
      .resolves({
        EventSourceMappings: [
          {
            FunctionArn: `${FunctionArn}:live`,
            EventSourceArn: arn('sqs', 'jobs'),
          },
          {
            FunctionArn,
            EventSourceArn: arn('dynamodb', 'table/carts/stream/2026'),
          },
          { FunctionArn, EventSourceArn: arn('kinesis', 'stream/clicks') },
        ],
      });
    const references = {
      triggers: [
        { externalId: arn('sqs', 'jobs') },
        { externalId: arn('dynamodb', 'table/carts') },
      ],
      network: VPC,
      subnets: [SUBNET],
    };
    const { byId } = await scan(['function']);
    expect(byId.get(FunctionArn)).toMatchObject({
      spec: { runtime: 'nodejs24.x' },
    });
    expect(byId.get(FunctionArn)?.references).toEqual(references);
    // Default VPCs aren't imported, so nothing should point at them.
    expect(byId.get(arn('lambda', 'function:image'))).toMatchObject({
      spec: { runtime: 'image' },
      references: {},
    });

    iam.on(ListRolesCommand).resolves({
      Roles: [
        { Arn: Role, RoleName: 'worker', Path: '/' },
        { Arn: 'x', RoleName: 'svc', Path: '/aws-service-role/x/' },
        { Arn: 'y', RoleName: 'sso', Path: '/aws-reserved/sso/' },
      ] as any,
    });
    const withRoles = await scan(['function', 'identity']);
    expect(withRoles.byId.get(FunctionArn)?.references).toEqual({
      ...references,
      identity: { externalId: Role },
    });
    expect(withRoles.byId.size).toBe(3);
  });

  it('imports EKS clusters', async () => {
    eks
      .on(ListClustersCommand)
      .resolves({ clusters: ['apps'] })
      .on(DescribeClusterCommand)
      .resolves({
        cluster: {
          arn: arn('eks', 'cluster/apps'),
          version: '1.34',
          endpoint: 'https://eks.example',
          resourcesVpcConfig: {
            vpcId: 'vpc-main',
            subnetIds: ['subnet-main'],
          },
          tags: { team: 'apps' },
        },
      });
    const { byId } = await scan(['cluster']);
    expect(byId.get(arn('eks', 'cluster/apps'))).toMatchObject({
      spec: { kubernetesVersion: '1.34', endpoint: 'https://eks.example' },
      references: { network: VPC, subnets: [SUBNET] },
      tags: { team: 'apps' },
    });
  });

  it('imports load balancers with what they send traffic to', async () => {
    const lb = arn('elasticloadbalancing', 'loadbalancer/app/web/1');
    elb
      .on(DescribeLoadBalancersCommand)
      .resolves({
        LoadBalancers: [
          {
            LoadBalancerArn: lb,
            LoadBalancerName: 'web',
            Type: 'application',
            Scheme: 'internet-facing',
            DNSName: 'web.example',
            VpcId: 'vpc-main',
            AvailabilityZones: [{ SubnetId: 'subnet-main' }],
          },
        ],
      })
      .on(DescribeTargetGroupsCommand)
      .resolves({
        TargetGroups: [
          {
            TargetGroupArn: 'tg-lambda',
            TargetType: 'lambda',
            LoadBalancerArns: [lb],
          },
          {
            TargetGroupArn: 'tg-vm',
            TargetType: 'instance',
            LoadBalancerArns: [lb],
          },
        ],
      })
      .on(DescribeTargetHealthCommand, { TargetGroupArn: 'tg-lambda' })
      .resolves({
        TargetHealthDescriptions: [
          { Target: { Id: `${arn('lambda', 'function:worker')}:live` } },
        ],
      })
      .on(DescribeTargetHealthCommand, { TargetGroupArn: 'tg-vm' })
      .resolves({ TargetHealthDescriptions: [{ Target: { Id: 'i-1' } }] });
    ec2.on(DescribeInstancesCommand).resolves({
      Reservations: [
        {
          Instances: [
            {
              InstanceId: 'i-1',
              InstanceType: 't4g.small',
              ImageId: 'ami-1',
              VpcId: 'vpc-main',
              SubnetId: 'subnet-main',
              Placement: { AvailabilityZone: 'us-east-1a' },
              State: { Name: 'running' },
            },
            { InstanceId: 'i-2', State: { Name: 'terminated' } },
          ],
        },
      ],
    });
    const { byId } = await scan(['load-balancer']);
    expect(byId.get(lb)).toMatchObject({
      spec: { scheme: 'external', layer: 'l7', dnsName: 'web.example' },
      references: {
        network: VPC,
        subnets: [SUBNET],
        targets: [{ externalId: arn('lambda', 'function:worker') }],
      },
    });
    const withVms = await scan(['load-balancer', 'vm']);
    expect(withVms.byId.get(lb)?.references?.targets).toHaveLength(2);
    expect(withVms.byId.get(arn('ec2', 'instance/i-1'))).toMatchObject({
      name: 'i-1',
      spec: { machineType: 't4g.small', image: 'ami-1', zone: 'us-east-1a' },
      references: { network: VPC, subnet: SUBNET },
    });
    expect(withVms.byId.size).toBe(2);
  });
});

it('imports caches, with a group instead of its nodes', async () => {
  elasticache
    .on(DescribeReplicationGroupsCommand)
    .resolves({
      ReplicationGroups: [
        {
          ARN: arn('elasticache', 'replicationgroup:sessions'),
          ReplicationGroupId: 'sessions',
          Engine: 'valkey',
          CacheNodeType: 'cache.t4g.micro',
          NodeGroups: [{ PrimaryEndpoint: { Address: 'sessions.example' } }],
        },
      ],
    })
    .on(DescribeCacheClustersCommand)
    .resolves({
      CacheClusters: [
        { ReplicationGroupId: 'sessions', EngineVersion: '8.0.1' },
        {
          ARN: arn('elasticache', 'cluster:old'),
          CacheClusterId: 'old',
          Engine: 'memcached',
          EngineVersion: '1.6.22',
        },
      ],
    })
    .on(DescribeServerlessCachesCommand)
    .resolves({
      ServerlessCaches: [
        {
          ARN: arn('elasticache', 'serverlesscache:new'),
          ServerlessCacheName: 'new',
          Engine: 'redis',
          MajorEngineVersion: '7',
        },
      ],
    });
  const { byId } = await scan(['cache']);
  expect([...byId.values()].map(r => [r.name, r.spec])).toEqual([
    [
      'sessions',
      {
        engine: 'valkey',
        engineVersion: '8.0',
        tier: 'cache.t4g.micro',
        endpoint: 'sessions.example',
      },
    ],
    ['old', expect.objectContaining({ engine: 'memcached' })],
    [
      'new',
      expect.objectContaining({ engineVersion: '7', tier: 'serverless' }),
    ],
  ]);
});

it('connects topics to queues, and queues to their dead letter queue', async () => {
  const url = (name: string) => `https://sqs.example/${OWN}/${name}`;
  sqs
    .on(ListQueuesCommand)
    .resolvesOnce({ QueueUrls: [url('jobs')], NextToken: 'more' })
    .resolves({ QueueUrls: [url('dead.fifo'), url('gone')] })
    .on(GetQueueAttributesCommand, { QueueUrl: url('jobs') })
    .resolves({
      Attributes: {
        QueueArn: arn('sqs', 'jobs'),
        RedrivePolicy: JSON.stringify({
          deadLetterTargetArn: arn('sqs', 'dead.fifo'),
        }),
      },
    })
    .on(GetQueueAttributesCommand, { QueueUrl: url('dead.fifo') })
    .resolves({
      Attributes: { QueueArn: arn('sqs', 'dead.fifo'), FifoQueue: 'true' },
    })
    .on(GetQueueAttributesCommand, { QueueUrl: url('gone') })
    .rejects(named('QueueDoesNotExist'));
  sns
    .on(ListTopicsCommand)
    .resolves({ Topics: [{ TopicArn: arn('sns', 'orders') }] })
    .on(ListSubscriptionsCommand)
    .resolves({
      Subscriptions: [
        {
          TopicArn: arn('sns', 'orders'),
          Protocol: 'sqs',
          Endpoint: arn('sqs', 'jobs'),
        },
        {
          TopicArn: arn('sns', 'orders'),
          Protocol: 'email',
          Endpoint: 'someone@example.com',
        },
      ],
    });
  const { byId, plan } = await scan(['queue', 'topic']);
  expect(byId.size).toBe(3);
  expect(byId.get(arn('sqs', 'jobs'))).toMatchObject({
    spec: { fifo: false, url: url('jobs') },
    references: { deadLetterQueue: { externalId: arn('sqs', 'dead.fifo') } },
  });
  expect(byId.get(arn('sqs', 'dead.fifo'))?.spec?.fifo).toBe(true);
  const topic = plan.changes.find(c => c.name === 'prod-orders') as any;
  expect(topic.content).toMatch(/subscribers:\n\s+- prod-jobs\n/);
  expect(topic.content).not.toContain('example.com');
});

it('links secrets to customer keys, and leaves out what AWS manages', async () => {
  const metadata = (id: string, more = {}) => ({
    KeyMetadata: {
      KeyId: id,
      Arn: arn('kms', `key/${id}`),
      KeyManager: 'CUSTOMER',
      KeyState: 'Enabled',
      KeyUsage: 'ENCRYPT_DECRYPT',
      KeySpec: 'SYMMETRIC_DEFAULT',
      Origin: 'AWS_KMS',
      ...more,
    } as any,
  });
  kms
    .on(ListKeysCommand)
    .resolves({
      Keys: ['app', 'managed', 'dying'].map(KeyId => ({ KeyId })),
    })
    .on(ListAliasesCommand)
    .resolves({
      Aliases: [
        { AliasName: 'alias/data', TargetKeyId: 'app' },
        { AliasName: 'alias/aws/secretsmanager', TargetKeyId: 'managed' },
      ],
    })
    .on(DescribeKeyCommand, { KeyId: 'app' })
    .resolves(metadata('app'))
    .on(DescribeKeyCommand, { KeyId: 'managed' })
    .resolves(metadata('managed', { KeyManager: 'AWS' }))
    .on(DescribeKeyCommand, { KeyId: 'dying' })
    .resolves(metadata('dying', { KeyState: 'PendingDeletion' }))
    .on(GetKeyRotationStatusCommand)
    .resolves({ KeyRotationEnabled: true, RotationPeriodInDays: 365 });
  const foreign = `arn:aws:kms:${REGION}:${OTHER}:key/theirs`;
  secrets.on(ListSecretsCommand).resolves({
    SecretList: [
      {
        ARN: 'by-alias',
        Name: 'a',
        KmsKeyId: 'alias/data',
        RotationEnabled: true,
        RotationRules: { AutomaticallyAfterDays: 30 },
        Tags: [{ Key: 'team', Value: 'apps' }],
      },
      { ARN: 'by-arn', Name: 'b', KmsKeyId: arn('kms', 'key/app') },
      { ARN: 'by-managed', Name: 'c', KmsKeyId: arn('kms', 'key/managed') },
      { ARN: 'by-foreign', Name: 'd', KmsKeyId: foreign },
      { ARN: 'rds-made', Name: 'e', OwningService: 'rds' },
    ],
  });
  const { byId } = await scan(['key', 'secret']);
  const key = { externalId: arn('kms', 'key/app') };
  expect(byId.get(key.externalId)).toMatchObject({
    name: 'data',
    spec: {
      purpose: 'encrypt',
      protection: 'hsm',
      rotation: { enabled: true, interval: '365d' },
    },
  });
  expect(byId.get('by-alias')).toMatchObject({
    spec: { rotation: { enabled: true, interval: '30d' } },
    tags: { team: 'apps' },
  });
  expect(
    ['by-alias', 'by-arn', 'by-managed', 'by-foreign'].map(
      id => byId.get(id)?.references?.encryptionKey,
    ),
  ).toEqual([key, key, undefined, { externalId: foreign }]);
  expect(byId.size).toBe(5);
});

it('imports registries, with tags from the tagging API', async () => {
  ecr.on(DescribeRepositoriesCommand).resolves({
    repositories: [
      {
        repositoryArn: arn('ecr', 'repository/apps/web'),
        repositoryName: 'apps/web',
        repositoryUri: `${OWN}.dkr.ecr.${REGION}.amazonaws.com/apps/web`,
      },
    ],
  });
  tagging.on(GetResourcesCommand).resolves({
    ResourceTagMappingList: [
      {
        ResourceARN: arn('ecr', 'repository/apps/web'),
        Tags: [{ Key: 'team', Value: 'apps' }],
      },
    ],
  });
  const { byId } = await scan(['registry']);
  expect(byId.get(arn('ecr', 'repository/apps/web'))).toMatchObject({
    spec: { format: 'docker', visibility: 'private' },
    tags: { team: 'apps' },
  });
});

it('gives only certificates that do not renew an expiry', async () => {
  const NotAfter = new Date('2027-01-01T00:00:00Z');
  acm
    .on(ListCertificatesCommand)
    .resolves({
      CertificateSummaryList: [
        { CertificateArn: 'issued' },
        { CertificateArn: 'imported' },
      ],
    })
    .on(DescribeCertificateCommand, { CertificateArn: 'issued' })
    .resolves({
      Certificate: {
        DomainName: 'example.com',
        SubjectAlternativeNames: ['www.example.com', 'example.com'],
        Issuer: 'Amazon',
        Type: 'AMAZON_ISSUED',
        NotAfter,
      },
    })
    .on(DescribeCertificateCommand, { CertificateArn: 'imported' })
    .resolves({
      Certificate: { DomainName: 'example.org', Type: 'IMPORTED', NotAfter },
    });
  const { byId } = await scan(['certificate']);
  expect(byId.get('issued')?.spec).toEqual({
    domains: ['example.com', 'www.example.com'],
    issuer: 'Amazon',
    autoRenew: true,
    expiresAt: undefined,
  });
  expect(byId.get('imported')?.spec).toMatchObject({
    autoRenew: false,
    expiresAt: '2027-01-01T00:00:00.000Z',
  });
  const [call] = acm.commandCalls(ListCertificatesCommand);
  expect(call.args[0].input.Includes?.keyTypes).toContain('EC_prime256v1');
});

it('imports buckets, zones and distributions once per account', async () => {
  s3.on(ListBucketsCommand)
    .resolves({
      Buckets: [
        { Name: 'site', BucketRegion: 'us-west-2' },
        { Name: 'plain', BucketRegion: REGION },
      ],
    })
    .on(GetBucketVersioningCommand, { Bucket: 'site' })
    .resolves({ Status: 'Enabled' })
    .on(GetPublicAccessBlockCommand, { Bucket: 'site' })
    .resolves({
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        IgnorePublicAcls: true,
        BlockPublicPolicy: true,
        RestrictPublicBuckets: true,
      },
    })
    .on(GetBucketEncryptionCommand, { Bucket: 'site' })
    .resolves({
      ServerSideEncryptionConfiguration: {
        Rules: [
          {
            ApplyServerSideEncryptionByDefault: {
              SSEAlgorithm: 'aws:kms',
              KMSMasterKeyID: arn('kms', 'key/app'),
            },
          },
        ],
      },
    })
    .on(GetPublicAccessBlockCommand, { Bucket: 'plain' })
    .rejects(named('NoSuchPublicAccessBlockConfiguration'))
    .on(GetBucketTaggingCommand, { Bucket: 'plain' })
    .rejects(named('NoSuchTagSet'));
  route53
    .on(ListHostedZonesCommand)
    .resolves({
      HostedZones: [
        {
          Id: '/hostedzone/Z1',
          Name: 'example.com.',
          CallerReference: 'x',
          Config: { PrivateZone: false },
        },
        {
          Id: '/hostedzone/Z2',
          Name: 'internal.',
          CallerReference: 'y',
          Config: { PrivateZone: true },
        },
      ],
    })
    .on(GetHostedZoneCommand)
    .resolves({ DelegationSet: { NameServers: ['ns-2', 'ns-1'] } });
  cloudfront.on(ListDistributionsCommand).resolves({
    DistributionList: {
      Items: [
        {
          ARN: `arn:aws:cloudfront::${OWN}:distribution/E1`,
          Id: 'E1',
          DomainName: 'd1.cloudfront.net',
          Aliases: { Quantity: 1, Items: ['www.example.com'] },
          Origins: {
            Quantity: 2,
            Items: [
              { Id: 'a', DomainName: 'site.s3.us-west-2.amazonaws.com' },
              { Id: 'b', DomainName: 'api.example.com' },
            ],
          },
        },
      ],
    } as any,
  });
  const { byId } = await scan(['bucket', 'dns-zone', 'cdn'], {
    regions: [REGION, 'us-west-2'],
  });
  expect(byId.size).toBe(5);
  expect(byId.get('arn:aws:s3:::site')).toMatchObject({
    region: 'us-west-2',
    spec: { versioning: true, publicAccess: false },
    references: { encryptionKey: { externalId: arn('kms', 'key/app') } },
  });
  expect(byId.get('arn:aws:s3:::plain')).toMatchObject({
    spec: { versioning: false, publicAccess: undefined },
  });
  expect(byId.get('arn:aws:route53:::hostedzone/Z1')).toMatchObject({
    name: 'example.com',
    spec: {
      domain: 'example.com',
      visibility: 'public',
      nameservers: ['ns-1', 'ns-2'],
    },
  });
  expect(byId.get('arn:aws:route53:::hostedzone/Z2')?.spec).toMatchObject({
    visibility: 'private',
  });
  expect(byId.get(`arn:aws:cloudfront::${OWN}:distribution/E1`)).toMatchObject({
    name: 'www.example.com',
    spec: { domains: ['www.example.com', 'd1.cloudfront.net'] },
    references: { origins: [{ externalId: 'arn:aws:s3:::site' }] },
  });
  expect(s3.commandCalls(ListBucketsCommand)).toHaveLength(1);
});

it('imports the record sets of hosted zones', async () => {
  const zone = 'arn:aws:route53:::hostedzone/Z1';
  route53
    .on(ListHostedZonesCommand)
    .resolves({
      HostedZones: [
        { Id: '/hostedzone/Z1', Name: 'example.com.', CallerReference: 'x' },
      ],
    })
    .on(ListResourceRecordSetsCommand)
    .resolvesOnce({
      ResourceRecordSets: [
        { Name: 'example.com.', Type: 'SOA', TTL: 900, ResourceRecords: [] },
        { Name: 'example.com.', Type: 'NS', TTL: 900, ResourceRecords: [] },
        {
          Name: 'example.com.',
          Type: 'MX',
          TTL: 300,
          ResourceRecords: [
            { Value: '20 mx2.example.net.' },
            { Value: '10 mx1.example.net.' },
          ],
        },
        {
          Name: '\\052.example.com.',
          Type: 'A',
          AliasTarget: {
            HostedZoneId: 'Z35',
            DNSName: 'dualstack.web-1.us-east-1.elb.amazonaws.com.',
            EvaluateTargetHealth: false,
          },
        },
      ],
      IsTruncated: true,
      NextRecordName: 'api.example.com.',
      NextRecordType: 'CNAME',
      NextRecordIdentifier: 'eu/1',
      MaxItems: 4,
    })
    .resolvesOnce({
      ResourceRecordSets: [
        {
          Name: 'api.example.com.',
          Type: 'CNAME',
          SetIdentifier: 'eu/1',
          Weight: 0,
          TTL: 60,
          ResourceRecords: [{ Value: 'eu.example.net.' }],
        },
        { Name: 'dev.example.com.', Type: 'NS', TTL: 60, ResourceRecords: [] },
        {
          Name: 'site.example.com.',
          Type: 'A',
          AliasTarget: {
            HostedZoneId: 'Z3',
            DNSName: 's3-website-us-east-1.amazonaws.com.',
            EvaluateTargetHealth: false,
          },
        },
      ],
      IsTruncated: false,
      MaxItems: 4,
    });

  const { byId } = await scan(['dns-record']);
  expect([...byId.keys()].sort()).toEqual([
    `${zone}/recordset/*.example.com/A`,
    `${zone}/recordset/api.example.com/CNAME/eu%2F1`,
    `${zone}/recordset/dev.example.com/NS`,
    `${zone}/recordset/example.com/MX`,
    `${zone}/recordset/site.example.com/A`,
  ]);
  expect(byId.get(`${zone}/recordset/example.com/MX`)).toMatchObject({
    name: 'example.com MX',
    spec: {
      domain: 'example.com',
      recordType: 'MX',
      values: ['10 mx1.example.net', '20 mx2.example.net'],
      ttl: 300,
    },
    references: { dnsZone: { externalId: zone } },
  });
  expect(byId.get(`${zone}/recordset/*.example.com/A`)?.spec).toMatchObject({
    values: ['dualstack.web-1.us-east-1.elb.amazonaws.com'],
    ttl: undefined,
  });
  expect(
    byId.get(`${zone}/recordset/api.example.com/CNAME/eu%2F1`),
  ).toMatchObject({
    name: 'api.example.com CNAME eu/1',
    spec: { routingPolicy: 'weighted', values: ['eu.example.net'] },
  });
  expect(
    byId.get(`${zone}/recordset/site.example.com/A`)?.references,
  ).toMatchObject({
    targets: [{ externalId: 'arn:aws:s3:::site.example.com' }],
  });
  const calls = route53.commandCalls(ListResourceRecordSetsCommand);
  expect(calls).toHaveLength(2);
  expect(calls[1].args[0].input).toEqual({
    HostedZoneId: '/hostedzone/Z1',
    StartRecordName: 'api.example.com.',
    StartRecordType: 'CNAME',
    StartRecordIdentifier: 'eu/1',
  });
});

it('has a scanner for every mapping, and the other way around', () => {
  expect(
    new Set([
      'account',
      ...Object.keys(GLOBAL_SCANNERS),
      ...Object.keys(REGIONAL_SCANNERS),
    ]),
  ).toEqual(new Set(AWS_MAPPINGS.map(m => m.type)));
});

it('keeps the session policy read-only and within the size AWS allows', () => {
  expect(JSON.stringify(READ_ONLY_POLICY).length).toBeLessThan(2048);
  const [general, apiGateway] = READ_ONLY_POLICY.Statement;
  for (const action of general.Action) {
    // Connecting to a Kafka cluster doesn't allow reading from it.
    if (action === 'kafka-cluster:Connect') continue;
    expect(action).toMatch(/:(Describe|Get|List)/);
  }
  // Reading everything of API Gateway would include the values of API keys.
  expect(apiGateway.Action).toEqual(['apigateway:GET']);
  expect(apiGateway.Resource).not.toContain('*');
  expect(String(apiGateway.Resource)).not.toMatch(/apikeys/);
  expect(READ_ONLY_POLICY.Statement[0].Action).not.toContain(
    'secretsmanager:GetSecretValue',
  );
});

describe('helpers', () => {
  it('limits how much runs at once, and keeps the order', async () => {
    let running = 0;
    let most = 0;
    const results = await mapLimit(
      [1, 2, 3, 4, 5],
      async n => {
        running += 1;
        most = Math.max(most, running);
        await new Promise(resolve => setTimeout(resolve, 1));
        running -= 1;
        return n * 2;
      },
      2,
    );
    expect(results).toEqual([2, 4, 6, 8, 10]);
    expect(most).toBe(2);
  });

  it('drops patch versions', () => {
    expect(
      ['16.4', '8.0.35', '8.0.mysql_aurora.3.04.0', '7'].map(minorVersion),
    ).toEqual(['16.4', '8.0', '8.0', '7']);
  });
});

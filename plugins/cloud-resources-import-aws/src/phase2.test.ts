import {
  APIGatewayClient,
  GetResourcesCommand,
  GetRestApisCommand,
  GetVpcLinksCommand,
} from '@aws-sdk/client-api-gateway';
import {
  ApiGatewayV2Client,
  GetApiMappingsCommand,
  GetApisCommand,
  GetDomainNamesCommand,
  GetIntegrationsCommand,
} from '@aws-sdk/client-apigatewayv2';
import {
  AppRunnerClient,
  DescribeServiceCommand,
  ListServicesCommand as ListAppRunnerServicesCommand,
} from '@aws-sdk/client-apprunner';
import {
  DescribeInstancesCommand,
  DescribeInternetGatewaysCommand,
  DescribeNatGatewaysCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeTransitGatewayAttachmentsCommand,
  DescribeTransitGatewaysCommand,
  DescribeVpcEndpointServiceConfigurationsCommand,
  DescribeVpcEndpointsCommand,
  DescribeVpcsCommand,
  DescribeVpnGatewaysCommand,
  EC2Client,
} from '@aws-sdk/client-ec2';
import {
  DescribeClustersCommand,
  DescribeServicesCommand,
  DescribeTaskDefinitionCommand,
  ECSClient,
  ListClustersCommand,
  ListServicesCommand,
} from '@aws-sdk/client-ecs';
import {
  DescribeFileSystemsCommand,
  DescribeMountTargetsCommand,
  EFSClient,
} from '@aws-sdk/client-efs';
import {
  DescribeClusterCommand,
  EKSClient,
  ListClustersCommand as ListEksClustersCommand,
} from '@aws-sdk/client-eks';
import {
  DescribeLoadBalancersCommand,
  ElasticLoadBalancingV2Client,
} from '@aws-sdk/client-elastic-load-balancing-v2';
import {
  DescribeFileSystemsCommand as DescribeFsxCommand,
  FSxClient,
} from '@aws-sdk/client-fsx';
import {
  KafkaClient,
  ListClustersV2Command,
  ListTopicsCommand,
} from '@aws-sdk/client-kafka';
import {
  DescribeStreamSummaryCommand,
  KinesisClient,
  ListStreamsCommand,
} from '@aws-sdk/client-kinesis';
import {
  DescribeKeyCommand,
  KMSClient,
  ListKeysCommand,
} from '@aws-sdk/client-kms';
import {
  LambdaClient,
  ListEventSourceMappingsCommand,
} from '@aws-sdk/client-lambda';
import {
  DescribeFirewallCommand,
  ListFirewallPoliciesCommand,
  ListFirewallsCommand,
  NetworkFirewallClient,
} from '@aws-sdk/client-network-firewall';
import {
  DescribeClustersCommand as DescribeRedshiftClustersCommand,
  RedshiftClient,
} from '@aws-sdk/client-redshift';
import {
  ListNamespacesCommand,
  ListWorkgroupsCommand,
  RedshiftServerlessClient,
} from '@aws-sdk/client-redshift-serverless';
import { ResourceGroupsTaggingAPIClient } from '@aws-sdk/client-resource-groups-tagging-api';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import {
  DiscoveredResource,
  discoverResources,
  parseImportConfig,
  planImport,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { mockClient } from 'aws-sdk-client-mock';
import { createAwsProvider } from './provider';

const OWN = '111111111111';
const OTHER = '222222222222';
const REGION = 'us-east-1';
const arn = (service: string, rest: string) =>
  `arn:aws:${service}:${REGION}:${OWN}:${rest}`;
const id = (externalId: string) => ({ externalId });

const ec2 = mockClient(EC2Client);
const elb = mockClient(ElasticLoadBalancingV2Client);
const eks = mockClient(EKSClient);
const lambda = mockClient(LambdaClient);
const kms = mockClient(KMSClient);
const rest = mockClient(APIGatewayClient);
const http = mockClient(ApiGatewayV2Client);
const appRunner = mockClient(AppRunnerClient);
const ecs = mockClient(ECSClient);
const efs = mockClient(EFSClient);
const fsx = mockClient(FSxClient);
const kafka = mockClient(KafkaClient);
const kinesis = mockClient(KinesisClient);
const networkFirewall = mockClient(NetworkFirewallClient);
const redshift = mockClient(RedshiftClient);
const serverless = mockClient(RedshiftServerlessClient);
const sts = mockClient(STSClient);
const mocks = [
  ec2,
  elb,
  eks,
  lambda,
  kms,
  rest,
  http,
  appRunner,
  ecs,
  efs,
  fsx,
  kafka,
  kinesis,
  networkFirewall,
  redshift,
  serverless,
  sts,
  mockClient(ResourceGroupsTaggingAPIClient),
];

const VPC = id(arn('ec2', 'vpc/vpc-main'));
const SUBNET = id(arn('ec2', 'subnet/subnet-main'));
const KEY = id(arn('kms', 'key/k1'));
const LB = arn('elasticloadbalancing', 'loadbalancer/net/api/1');
const WORKER = arn('lambda', 'function:worker');

/** Scans one account and region, and checks the result against the schemas. */
async function scan(types: string[], more: Record<string, unknown> = {}) {
  const config = parseImportConfig({
    name: 'aws',
    repo: { owner: 'o', name: 'r' },
    defaults: { owner: 'group:default/platform' },
    sources: [
      { vendor: 'aws', accounts: [OWN], regions: [REGION], types, ...more },
    ],
  });
  const discovery = await discoverResources({
    config,
    providers: [
      createAwsProvider({
        credentials: async () => ({ accessKeyId: 'a', secretAccessKey: 'b' }),
      }),
    ],
    logger: { info: jest.fn(), warn: jest.fn() },
  });
  expect(discovery.sources[0].failures).toEqual([]);
  planImport({ config, discovery, files: [] });
  return new Map<string, DiscoveredResource>(
    discovery.resources.map(r => [r.externalId, r]),
  );
}

beforeEach(() => {
  for (const mock of mocks) {
    mock.reset();
    (mock as typeof sts).onAnyCommand().resolves({});
  }
  sts
    .on(GetCallerIdentityCommand)
    .resolves({ Account: OWN, Arn: `arn:aws:iam::${OWN}:user/me` });
  ec2
    .on(DescribeVpcsCommand)
    .resolves({
      Vpcs: [
        { VpcId: 'vpc-main', OwnerId: OWN },
        { VpcId: 'vpc-default', OwnerId: OWN, IsDefault: true },
      ],
    })
    .on(DescribeSubnetsCommand)
    .resolves({
      Subnets: [
        {
          SubnetId: 'subnet-main',
          SubnetArn: SUBNET.externalId,
          VpcId: 'vpc-main',
          OwnerId: OWN,
        },
      ],
    });
  kms
    .on(ListKeysCommand)
    .resolves({ Keys: [{ KeyId: 'k1' }] })
    .on(DescribeKeyCommand)
    .resolves({
      KeyMetadata: { KeyId: 'k1', Arn: KEY.externalId, KeyManager: 'CUSTOMER' },
    });
  elb.on(DescribeLoadBalancersCommand).resolves({
    LoadBalancers: [
      {
        LoadBalancerArn: LB,
        LoadBalancerName: 'api',
        Type: 'network',
        DNSName: 'API-1.elb.example',
        SecurityGroups: ['sg-web'],
      },
    ],
  });
});

it('imports gateways with the networks they connect', async () => {
  ec2
    .on(DescribeInternetGatewaysCommand)
    .resolves({
      InternetGateways: [
        {
          InternetGatewayId: 'igw-main',
          OwnerId: OWN,
          Attachments: [{ VpcId: 'vpc-main', State: 'attached' }],
          Tags: [{ Key: 'Name', Value: 'main' }],
        },
        {
          InternetGatewayId: 'igw-default',
          OwnerId: OWN,
          Attachments: [{ VpcId: 'vpc-default', State: 'attached' }],
        },
      ],
    })
    .on(DescribeNatGatewaysCommand)
    .resolves({
      NatGateways: [
        {
          NatGatewayId: 'nat-1',
          State: 'available',
          VpcId: 'vpc-main',
          SubnetId: 'subnet-main',
          NatGatewayAddresses: [
            { PublicIp: '198.51.100.9' },
            { PublicIp: '198.51.100.1' },
          ],
        },
        { NatGatewayId: 'nat-gone', State: 'deleted' },
      ],
    })
    .on(DescribeVpnGatewaysCommand)
    .resolves({
      VpnGateways: [
        {
          VpnGatewayId: 'vgw-1',
          State: 'available',
          VpcAttachments: [{ VpcId: 'vpc-main', State: 'attached' }],
        },
      ],
    })
    .on(DescribeTransitGatewaysCommand)
    .resolves({
      TransitGateways: [
        {
          TransitGatewayId: 'tgw-1',
          TransitGatewayArn: arn('ec2', 'transit-gateway/tgw-1'),
          OwnerId: OWN,
          State: 'available',
        },
        {
          TransitGatewayId: 'tgw-shared',
          TransitGatewayArn: 'shared',
          OwnerId: OTHER,
          State: 'available',
        },
      ],
    })
    .on(DescribeTransitGatewayAttachmentsCommand)
    .resolves({
      TransitGatewayAttachments: [
        ...[
          ['vpc-main', OWN],
          ['vpc-far', OTHER],
        ].map(([ResourceId, ResourceOwnerId]) => ({
          TransitGatewayId: 'tgw-1',
          ResourceType: 'vpc' as const,
          ResourceId,
          ResourceOwnerId,
          State: 'available' as const,
        })),
        { TransitGatewayId: 'tgw-1', ResourceType: 'vpn', ResourceId: 'v' },
      ],
    });
  const byId = await scan(['gateway']);
  expect([...byId.keys()]).toEqual([
    arn('ec2', 'internet-gateway/igw-main'),
    arn('ec2', 'natgateway/nat-1'),
    arn('ec2', 'vpn-gateway/vgw-1'),
    arn('ec2', 'transit-gateway/tgw-1'),
  ]);
  const [internet, nat, vpn, transit] = byId.values();
  expect(internet).toMatchObject({
    name: 'main',
    spec: { gatewayType: 'internet' },
    references: { networks: [VPC] },
  });
  expect(nat).toMatchObject({
    spec: {
      gatewayType: 'nat',
      publicIps: ['198.51.100.1', '198.51.100.9'],
    },
    references: { networks: [VPC], subnet: SUBNET },
  });
  expect(vpn).toMatchObject({
    spec: { gatewayType: 'vpn' },
    references: { networks: [VPC] },
  });
  expect(transit).toMatchObject({
    spec: { gatewayType: 'transit' },
    references: {
      networks: [VPC, id(`arn:aws:ec2:${REGION}:${OTHER}:vpc/vpc-far`)],
    },
  });
});

describe('firewalls', () => {
  const permissions = [
    {
      IpProtocol: 'tcp',
      FromPort: 443,
      ToPort: 443,
      IpRanges: [
        { CidrIp: '10.1.0.0/16' },
        { CidrIp: '10.0.0.0/16' },
        { CidrIp: '192.0.2.0/24', Description: 'office' },
      ],
      Ipv6Ranges: [{ CidrIpv6: '2001:db8::/32' }],
    },
    {
      IpProtocol: 'tcp',
      FromPort: 8000,
      ToPort: 8100,
      UserIdGroupPairs: [{ GroupId: 'sg-app', Description: 'app' }],
    },
    { IpProtocol: 'icmp', FromPort: 8, ToPort: -1, IpRanges: [] },
  ];
  const groups = (order: typeof permissions) => ({
    SecurityGroups: [
      { GroupId: 'sg-default', GroupName: 'default', OwnerId: OWN },
      {
        GroupId: 'sg-web',
        GroupName: 'web',
        OwnerId: OWN,
        VpcId: 'vpc-main',
        IpPermissions: order,
        IpPermissionsEgress: [
          { IpProtocol: '-1', IpRanges: [{ CidrIp: '0.0.0.0/0' }] },
        ],
      },
    ],
  });

  it('imports security groups, but not default ones', async () => {
    ec2.on(DescribeSecurityGroupsCommand).resolves(groups(permissions));
    ec2.on(DescribeInstancesCommand).resolves({
      Reservations: [
        {
          Instances: [
            { InstanceId: 'i-1', SecurityGroups: [{ GroupId: 'sg-web' }] },
          ],
        },
      ],
    });
    eks
      .on(ListEksClustersCommand)
      .resolves({ clusters: ['apps'] })
      .on(DescribeClusterCommand)
      .resolves({
        cluster: {
          name: 'apps',
          arn: arn('eks', 'cluster/apps'),
          resourcesVpcConfig: {
            securityGroupIds: ['sg-web'],
            clusterSecurityGroupId: 'sg-web',
          },
        },
      });
    const web = arn('ec2', 'security-group/sg-web');

    const alone = await scan(['firewall']);
    expect([...alone.keys()]).toEqual([web]);
    expect(alone.get(web)).toMatchObject({
      name: 'web',
      spec: {
        rules: [
          {
            direction: 'egress',
            action: 'allow',
            protocol: 'all',
            cidrBlocks: ['0.0.0.0/0'],
          },
          {
            direction: 'ingress',
            action: 'allow',
            protocol: 'tcp',
            ports: '443',
            cidrBlocks: ['10.0.0.0/16', '10.1.0.0/16', '2001:db8::/32'],
          },
          {
            direction: 'ingress',
            action: 'allow',
            protocol: 'tcp',
            ports: '443',
            cidrBlocks: ['192.0.2.0/24'],
            description: 'office',
          },
          {
            direction: 'ingress',
            action: 'allow',
            protocol: 'tcp',
            ports: '8000-8100',
            description: 'app (from sg-app)',
          },
        ],
      },
    });
    expect(alone.get(web)?.references).toEqual({ network: VPC });

    const all = await scan(['firewall', 'vm', 'load-balancer', 'cluster']);
    expect(all.get(web)?.references?.appliesTo).toEqual([
      id(arn('ec2', 'instance/i-1')),
      id(LB),
      id(arn('eks', 'cluster/apps')),
    ]);

    ec2
      .on(DescribeSecurityGroupsCommand)
      .resolves(groups([...permissions].reverse()));
    expect((await scan(['firewall'])).get(web)?.spec).toEqual(
      alone.get(web)?.spec,
    );
  });

  it('imports Network Firewall policies with the networks they protect', async () => {
    const policy = arn('network-firewall', 'firewall-policy/edge');
    networkFirewall
      .on(ListFirewallPoliciesCommand)
      .resolves({
        FirewallPolicies: [
          { Name: 'edge', Arn: policy },
          { Name: 'shared', Arn: policy.replace(OWN, OTHER) },
        ],
      })
      .on(ListFirewallsCommand)
      .resolves({ Firewalls: [{ FirewallArn: 'fw' }] })
      .on(DescribeFirewallCommand)
      .resolves({
        Firewall: {
          FirewallPolicyArn: policy,
          VpcId: 'vpc-main',
          SubnetMappings: [],
          FirewallId: 'fw',
        },
      });
    const byId = await scan(['firewall']);
    expect([...byId.keys()]).toEqual([policy]);
    expect(byId.get(policy)?.references).toEqual({ appliesTo: [VPC] });
  });
});

it('imports interface endpoints with the service behind them', async () => {
  const service = `com.amazonaws.vpce.${REGION}.vpce-svc-1`;
  ec2
    .on(DescribeVpcEndpointsCommand)
    .resolves({
      VpcEndpoints: [
        {
          VpcEndpointId: 'vpce-1',
          ServiceName: service,
          VpcId: 'vpc-main',
          SubnetIds: ['subnet-main'],
          OwnerId: OWN,
          State: 'Available',
          DnsEntries: [
            { DnsName: 'vpce-1-abc-us-east-1a.svc.example' },
            { DnsName: 'vpce-1-abc.svc.example' },
            { DnsName: 'api.internal' },
          ],
        },
        { VpcEndpointId: 'vpce-managed', RequesterManaged: true },
      ],
    })
    .on(DescribeVpcEndpointServiceConfigurationsCommand)
    .resolves({
      ServiceConfigurations: [
        { ServiceName: service, NetworkLoadBalancerArns: [LB] },
      ],
    });
  const byId = await scan(['private-endpoint']);
  expect([...byId.values()]).toEqual([
    expect.objectContaining({
      externalId: arn('ec2', 'vpc-endpoint/vpce-1'),
      name: 'vpce-svc-1-vpce-1',
      spec: { dnsName: 'vpce-1-abc.svc.example' },
      references: { service: id(LB), subnet: SUBNET, network: VPC },
    }),
  ]);
});

it('imports REST, HTTP and WebSocket APIs with their backends', async () => {
  rest
    .on(GetRestApisCommand)
    .resolves({ items: [{ id: 'r1', name: 'orders', tags: { team: 'web' } }] })
    .on(GetVpcLinksCommand)
    .resolves({ items: [{ id: 'link', targetArns: [LB] }] })
    .on(GetResourcesCommand, { restApiId: 'r1', embed: ['methods'] })
    .resolves({
      items: [
        {
          resourceMethods: {
            GET: {
              methodIntegration: {
                uri: `arn:aws:apigateway:${REGION}:lambda:path/2015-03-31/functions/${WORKER}:live/invocations`,
              },
            },
            POST: {
              methodIntegration: {
                uri: 'http://orders.internal/',
                connectionId: 'link',
              },
            },
            OPTIONS: { methodIntegration: { type: 'MOCK' } },
          },
        },
        {},
      ],
    });
  http
    .on(GetApisCommand)
    .resolvesOnce({
      Items: [
        {
          ApiId: 'h1',
          Name: 'shop',
          ProtocolType: 'HTTP',
          RouteSelectionExpression: '',
          ApiEndpoint: 'https://h1.example',
        },
      ],
      NextToken: 'more',
    })
    .resolves({
      Items: [
        {
          ApiId: 'w1',
          Name: 'chat',
          ProtocolType: 'WEBSOCKET',
          RouteSelectionExpression: '',
          ApiEndpoint: 'wss://w1.example',
          DisableExecuteApiEndpoint: true,
        },
      ],
    })
    .on(GetIntegrationsCommand, { ApiId: 'h1' })
    .resolves({
      Items: [
        { IntegrationUri: WORKER },
        {
          IntegrationUri: `${LB.replace(
            ':loadbalancer/',
            ':listener/',
          )}/listener1`,
        },
      ],
    })
    .on(GetIntegrationsCommand, { ApiId: 'w1' })
    .resolves({ Items: [{ IntegrationUri: 'http://api-1.elb.example/x' }] })
    .on(GetDomainNamesCommand)
    .resolves({
      Items: [
        { DomainName: 'api.example.com', ApiMappingSelectionExpression: '' },
      ],
    })
    .on(GetApiMappingsCommand)
    .resolves({ Items: [{ ApiId: 'r1', Stage: 'live' }] });
  const byId = await scan(['api-gateway', 'load-balancer']);
  const at = (path: string) =>
    byId.get(`arn:aws:apigateway:${REGION}::/${path}`);
  expect(at('restapis/r1')).toMatchObject({
    name: 'orders',
    tags: { team: 'web' },
    spec: {
      protocol: 'rest',
      endpoint: 'https://r1.execute-api.us-east-1.amazonaws.com',
      domains: ['api.example.com'],
    },
    references: { backends: [id(WORKER), id(LB)] },
  });
  expect(at('apis/h1')).toMatchObject({
    spec: { protocol: 'http', endpoint: 'https://h1.example' },
    references: { backends: [id(WORKER), id(LB)] },
  });
  expect(at('apis/w1')?.spec).toEqual({ protocol: 'websocket' });
  expect(at('apis/w1')?.references).toEqual({ backends: [id(LB)] });
});

it('imports Kinesis streams, but not a shard count that scales', async () => {
  const stream = (name: string) => arn('kinesis', `stream/${name}`);
  const summary = (name: string, more: object) => ({
    StreamDescriptionSummary: {
      StreamName: name,
      StreamARN: stream(name),
      StreamStatus: 'ACTIVE' as const,
      StreamCreationTimestamp: new Date(0),
      EnhancedMonitoring: [],
      RetentionPeriodHours: 24,
      OpenShardCount: 4,
      ...more,
    },
  });
  kinesis
    .on(ListStreamsCommand)
    .resolves({ StreamNames: ['clicks', 'logs'], HasMoreStreams: false })
    .on(DescribeStreamSummaryCommand, { StreamName: 'clicks' })
    .resolves(summary('clicks', { KeyId: 'k1' }))
    .on(DescribeStreamSummaryCommand, { StreamName: 'logs' })
    .resolves(
      summary('logs', {
        RetentionPeriodHours: 36,
        StreamModeDetails: { StreamMode: 'ON_DEMAND' },
      }),
    );
  lambda.on(ListEventSourceMappingsCommand).resolves({
    EventSourceMappings: [
      {
        EventSourceArn: `${stream('clicks')}/consumer/fast:1`,
        FunctionArn: `${WORKER}:live`,
      },
    ],
  });
  const byId = await scan(['stream']);
  expect(byId.get(stream('clicks'))).toMatchObject({
    spec: { engine: 'kinesis', partitions: 4, retention: '1d' },
    references: { consumers: [id(WORKER)], encryptionKey: KEY },
  });
  expect(byId.get(stream('logs'))?.spec).toEqual({
    engine: 'kinesis',
    partitions: undefined,
    retention: '36h',
  });
});

it('imports MSK clusters, and topics where MSK can list them', async () => {
  const cluster = (name: string, KafkaVersion: string) => ({
    ClusterArn: arn('kafka', `cluster/${name}/u`),
    ClusterName: name,
    ClusterType: 'PROVISIONED' as const,
    State: 'ACTIVE' as const,
    Provisioned: {
      BrokerNodeGroupInfo: undefined,
      NumberOfBrokerNodes: 3,
      CurrentBrokerSoftwareInfo: { KafkaVersion },
      EncryptionInfo: {
        EncryptionAtRest: { DataVolumeKMSKeyId: KEY.externalId },
      },
    },
  });
  const topic = arn('kafka', 'topic/events/u/orders');
  kafka
    .on(ListClustersV2Command)
    .resolves({
      ClusterInfoList: [cluster('events', '3.9.x'), cluster('old', '2.8.1')],
    })
    .on(ListTopicsCommand, { ClusterArn: arn('kafka', 'cluster/events/u') })
    .resolves({
      Topics: [
        { TopicArn: topic, TopicName: 'orders', PartitionCount: 6 },
        { TopicArn: 'internal', TopicName: '__consumer_offsets' },
      ],
    });
  lambda.on(ListEventSourceMappingsCommand).resolves({
    EventSourceMappings: [
      {
        EventSourceArn: arn('kafka', 'cluster/events/u'),
        Topics: ['orders'],
        FunctionArn: WORKER,
      },
    ],
  });
  const byId = await scan(['stream']);
  expect([...byId.keys()]).toEqual([
    arn('kafka', 'cluster/events/u'),
    topic,
    arn('kafka', 'cluster/old/u'),
  ]);
  expect(byId.get(arn('kafka', 'cluster/events/u'))?.references).toEqual({
    encryptionKey: KEY,
  });
  expect(byId.get(topic)).toMatchObject({
    name: 'events-orders',
    spec: { engine: 'kafka', partitions: 6 },
    references: { consumers: [id(WORKER)] },
  });
  expect(kafka.commandCalls(ListTopicsCommand)).toHaveLength(1);
});

it('imports ECS services and the clusters they run on', async () => {
  const cluster = arn('ecs', 'cluster/apps');
  const service = (n: number) => arn('ecs', `service/apps/s${n}`);
  const role = `arn:aws:iam::${OWN}:role/task`;
  ecs
    .on(ListClustersCommand)
    .resolves({ clusterArns: [cluster] })
    .on(DescribeClustersCommand)
    .resolves({
      clusters: [
        { clusterArn: cluster, clusterName: 'apps', status: 'ACTIVE' },
        { clusterArn: 'x', clusterName: 'gone', status: 'INACTIVE' },
      ],
    })
    .on(ListServicesCommand)
    .resolves({ serviceArns: Array.from({ length: 11 }, (_, n) => service(n)) })
    .on(DescribeServicesCommand)
    .callsFake(({ services }) => ({
      services: services.map((serviceArn: string) => ({
        serviceArn,
        serviceName: serviceArn.split('/').pop(),
        clusterArn: cluster,
        status: 'ACTIVE',
        taskDefinition: 'web:7',
        loadBalancers: [{ containerName: 'web' }],
        networkConfiguration: {
          awsvpcConfiguration: { subnets: ['subnet-main'] },
        },
        tags: [{ key: 'team', value: 'web' }],
      })),
    }))
    .on(DescribeTaskDefinitionCommand)
    .resolves({
      taskDefinition: {
        taskRoleArn: role,
        containerDefinitions: [
          { name: 'proxy', image: 'envoy:1' },
          { name: 'web', image: 'ghcr.io/example/web:2.1' },
        ],
      },
    });
  const byId = await scan(['container-service', 'cluster']);
  expect(byId.size).toBe(12);
  // AWS describes at most ten at once.
  expect(ecs.commandCalls(DescribeServicesCommand)).toHaveLength(2);
  expect(byId.get(cluster)).toMatchObject({ type: 'cluster', name: 'apps' });
  expect(byId.get(service(10))).toMatchObject({
    type: 'container-service',
    name: 's10',
    tags: { team: 'web' },
    spec: { image: 'ghcr.io/example/web' },
    references: { cluster: id(cluster), subnets: [SUBNET] },
  });
  // Neither is in the repo, so a reference to it would never resolve.
  const alone = await scan(['container-service']);
  expect(alone.get(service(0))?.references).toEqual({ subnets: [SUBNET] });
});

it('imports App Runner services, only where App Runner is', async () => {
  const service = arn('apprunner', 'service/site/1');
  appRunner
    .on(ListAppRunnerServicesCommand)
    .resolves({ ServiceSummaryList: [{ ServiceArn: service }] })
    .on(DescribeServiceCommand)
    .resolves({
      Service: {
        ServiceName: 'site',
        SourceConfiguration: {
          ImageRepository: {
            ImageIdentifier: 'public.ecr.aws/x/site:latest',
            ImageRepositoryType: 'ECR_PUBLIC',
          },
        },
      } as any,
    });
  const byId = await scan(['container-service']);
  expect(byId.get(service)).toMatchObject({
    name: 'site',
    spec: { image: 'public.ecr.aws/x/site' },
  });
  expect(
    (await scan(['container-service'], { regions: ['sa-east-1'] })).size,
  ).toBe(0);
});

it('imports Redshift clusters and workgroups with their key', async () => {
  redshift.on(DescribeRedshiftClustersCommand).resolves({
    Clusters: [
      {
        ClusterIdentifier: 'dw',
        Endpoint: { Address: 'dw.example', Port: 5439 },
        KmsKeyId: KEY.externalId,
        VpcId: 'vpc-main',
      },
    ],
  });
  const workgroup = arn('redshift-serverless', 'workgroup/1');
  serverless
    .on(ListWorkgroupsCommand)
    .resolves({
      workgroups: [
        {
          workgroupArn: workgroup,
          workgroupName: 'adhoc',
          namespaceName: 'main',
          endpoint: { address: 'adhoc.example' },
          subnetIds: ['subnet-main'],
        },
      ],
    })
    .on(ListNamespacesCommand)
    .resolves({
      namespaces: [{ namespaceName: 'main', kmsKeyId: 'AWS_OWNED_KMS_KEY' }],
    });
  const byId = await scan(['warehouse']);
  expect(byId.get(arn('redshift', 'cluster:dw'))).toMatchObject({
    spec: { engine: 'redshift', endpoint: 'dw.example' },
    references: { encryptionKey: KEY, network: VPC },
  });
  expect(byId.get(workgroup)).toMatchObject({
    name: 'adhoc',
    spec: { engine: 'redshift', endpoint: 'adhoc.example' },
  });
  expect(byId.get(workgroup)?.references).toEqual({ subnets: [SUBNET] });
});

it('imports EFS, and FSx only when asked', async () => {
  const shared = arn('elasticfilesystem', 'file-system/fs-1');
  const windows = arn('fsx', 'file-system/fs-2');
  efs
    .on(DescribeFileSystemsCommand)
    .resolves({
      FileSystems: [
        {
          FileSystemId: 'fs-1',
          FileSystemArn: shared,
          Name: 'shared',
          KmsKeyId: KEY.externalId,
          ThroughputMode: 'provisioned',
          ProvisionedThroughputInMibps: 128,
          LifeCycleState: 'available',
        } as any,
      ],
    })
    .on(DescribeMountTargetsCommand, { FileSystemId: 'fs-1' })
    .resolves({
      MountTargets: [{ SubnetId: 'subnet-main', VpcId: 'vpc-main' } as any],
    });
  fsx.on(DescribeFsxCommand).resolves({
    FileSystems: [
      {
        FileSystemId: 'fs-2',
        ResourceARN: windows,
        FileSystemType: 'WINDOWS',
        SubnetIds: ['subnet-main'],
        WindowsConfiguration: { ThroughputCapacity: 32 },
      },
    ],
  });
  const byId = await scan(['filesystem']);
  expect([...byId.keys()]).toEqual([shared]);
  expect(byId.get(shared)).toMatchObject({
    name: 'shared',
    spec: { protocol: 'nfs', throughput: '128 MiB/s' },
    references: { encryptionKey: KEY, network: VPC, subnets: [SUBNET] },
  });
  const withFsx = await scan(['filesystem'], { includeFsx: true });
  expect(withFsx.get(windows)).toMatchObject({
    spec: { protocol: 'smb', throughput: '32 MB/s' },
    references: { subnets: [SUBNET] },
  });
});

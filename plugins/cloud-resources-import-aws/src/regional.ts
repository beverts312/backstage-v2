import {
  ACMClient,
  DescribeCertificateCommand,
  KeyAlgorithm,
  paginateListCertificates,
} from '@aws-sdk/client-acm';
import {
  DescribeTableCommand,
  DynamoDBClient,
  paginateListTables,
} from '@aws-sdk/client-dynamodb';
import {
  EC2Client,
  Instance,
  paginateDescribeInstances,
  paginateDescribeSubnets,
  paginateDescribeVpcPeeringConnections,
  paginateDescribeVpcs,
} from '@aws-sdk/client-ec2';
import { ECRClient, paginateDescribeRepositories } from '@aws-sdk/client-ecr';
import {
  Cluster,
  DescribeClusterCommand,
  EKSClient,
  paginateListClusters,
} from '@aws-sdk/client-eks';
import {
  DescribeTargetHealthCommand,
  ElasticLoadBalancingV2Client,
  LoadBalancer,
  TargetGroup,
  paginateDescribeLoadBalancers,
  paginateDescribeTargetGroups,
} from '@aws-sdk/client-elastic-load-balancing-v2';
import {
  ElastiCacheClient,
  paginateDescribeCacheClusters,
  paginateDescribeReplicationGroups,
  paginateDescribeServerlessCaches,
} from '@aws-sdk/client-elasticache';
import {
  DescribeKeyCommand,
  GetKeyRotationStatusCommand,
  KMSClient,
  KeyMetadata,
  paginateListAliases,
  paginateListKeys,
} from '@aws-sdk/client-kms';
import {
  EventSourceMappingConfiguration,
  LambdaClient,
  paginateListEventSourceMappings,
  paginateListFunctions,
} from '@aws-sdk/client-lambda';
import {
  RDSClient,
  paginateDescribeDBClusters,
  paginateDescribeDBInstances,
} from '@aws-sdk/client-rds';
import {
  SecretsManagerClient,
  paginateListSecrets,
} from '@aws-sdk/client-secrets-manager';
import {
  SNSClient,
  paginateListSubscriptions,
  paginateListTopics,
} from '@aws-sdk/client-sns';
import {
  GetQueueAttributesCommand,
  SQSClient,
  paginateListQueues,
} from '@aws-sdk/client-sqs';
import { ExternalRef } from '@beverts312/backstage-plugin-cloud-resources-import';
import { apiGateways } from './apiGateways';
import {
  containerServices,
  ecsClusters,
  filesystems,
  streams,
  warehouses,
} from './data';
import { firewalls, gateways, privateEndpoints } from './networking';
import { ClientConfig } from './session';
import {
  Found,
  all,
  functionArn,
  lastSegment,
  mapLimit,
  minorVersion,
  nonEmpty,
  ref,
  refs,
  toTags,
  unlessError,
} from './util';

/** What the scanners of one account and region share. */
export interface RegionContext {
  config: ClientConfig;
  /** The start of ARNs of a service here, `arn:aws:<service>:<region>:<id>`. */
  arn(service: string): string;
  types: ReadonlySet<string>;
  includeDefaultVpcs: boolean;
  includeFsx: boolean;
  networks(): Promise<Networks>;
  keys(): Promise<Keys>;
  instances(): Promise<Instance[]>;
  loadBalancers(): Promise<LoadBalancer[]>;
  eksClusters(): Promise<Cluster[]>;
  eventSources(): Promise<EventSourceMappingConfiguration[]>;
}

export type Scanner = (ctx: RegionContext) => Promise<Found[]>;

/** The VPCs and subnets here, for resources that are in them. */
export interface Networks {
  found: Found[];
  network(id?: string): ExternalRef | undefined;
  subnet(id?: string): ExternalRef | undefined;
  /** Like `network`, for a VPC that can be in another account. */
  networkOf(id?: string, owner?: string): ExternalRef | undefined;
}

/** Reads the VPCs and subnets. Default ones are left out unless asked for. */
export async function readNetworks(ctx: RegionContext): Promise<Networks> {
  const client = new EC2Client(ctx.config);
  const [vpcs, subnets, peerings] = await Promise.all([
    all(paginateDescribeVpcs({ client }, {}), page => page.Vpcs),
    all(paginateDescribeSubnets({ client }, {}), page => page.Subnets),
    all(
      paginateDescribeVpcPeeringConnections(
        { client },
        { Filters: [{ Name: 'status-code', Values: ['active'] }] },
      ),
      page => page.VpcPeeringConnections,
    ),
  ]);
  const kept = vpcs.filter(v => ctx.includeDefaultVpcs || !v.IsDefault);
  const vpcArn = (id: string, owner?: string, region?: string) => {
    const own = ctx.arn('ec2').split(':');
    own[3] = region ?? own[3];
    own[4] = owner ?? own[4];
    return `${own.join(':')}:vpc/${id}`;
  };
  const networkIds = new Map(
    kept.map(v => [v.VpcId!, vpcArn(v.VpcId!, v.OwnerId)]),
  );
  // Subnets shared from another account are imported there.
  const visible = subnets.filter(s => networkIds.has(s.VpcId!));
  const subnetIds = new Map(visible.map(s => [s.SubnetId!, s.SubnetArn!]));
  const owner = ctx.arn('ec2').split(':')[4];

  return {
    network: id => ref(networkIds.get(id ?? '')),
    subnet: id => ref(subnetIds.get(id ?? '')),
    networkOf: (id, vpcOwner = owner) =>
      vpcOwner === owner
        ? ref(networkIds.get(id ?? ''))
        : ref(id && vpcArn(id, vpcOwner)),
    found: [
      ...kept
        .filter(v => !v.OwnerId || v.OwnerId === owner)
        .map(v => {
          const tags = toTags(v.Tags);
          return {
            type: 'network' as const,
            externalId: networkIds.get(v.VpcId!)!,
            name: tags.Name || v.VpcId!,
            spec: {
              cidrBlocks: nonEmpty(
                (v.CidrBlockAssociationSet ?? [])
                  .filter(a => a.CidrBlockState?.State === 'associated')
                  .map(a => a.CidrBlock!)
                  .sort(),
              ),
            },
            references: refs({
              peers: peerings.flatMap(p => {
                const ends = [p.RequesterVpcInfo, p.AccepterVpcInfo];
                if (!ends.some(end => end?.VpcId === v.VpcId)) return [];
                return ends
                  .filter(end => end?.VpcId && end.VpcId !== v.VpcId)
                  .map(end =>
                    ref(vpcArn(end!.VpcId!, end!.OwnerId, end!.Region)),
                  );
              }),
            }),
            tags,
          };
        }),
      ...visible
        .filter(s => !s.OwnerId || s.OwnerId === owner)
        .map(s => {
          const tags = toTags(s.Tags);
          return {
            type: 'subnet' as const,
            externalId: s.SubnetArn!,
            name: tags.Name || s.SubnetId!,
            spec: { cidrBlock: s.CidrBlock, zone: s.AvailabilityZone },
            references: refs({ network: ref(networkIds.get(s.VpcId!)) }),
            tags,
          };
        }),
    ],
  };
}

/** Reads the EC2 instances, without the ones that are gone. */
export async function readInstances(ctx: RegionContext): Promise<Instance[]> {
  const client = new EC2Client(ctx.config);
  const reservations = await all(
    paginateDescribeInstances({ client }, {}),
    page => page.Reservations,
  );
  return reservations
    .flatMap(r => r.Instances ?? [])
    .filter(
      i => !['terminated', 'shutting-down'].includes(i.State?.Name ?? ''),
    );
}

/** Reads the Application, Network and Gateway Load Balancers. */
export const readLoadBalancers = (ctx: RegionContext) =>
  all(
    paginateDescribeLoadBalancers(
      { client: new ElasticLoadBalancingV2Client(ctx.config) },
      {},
    ),
    page => page.LoadBalancers,
  );

/** Reads the EKS clusters. */
export async function readEksClusters(ctx: RegionContext): Promise<Cluster[]> {
  const client = new EKSClient(ctx.config);
  const names = await all(
    paginateListClusters({ client }, {}),
    page => page.clusters,
  );
  return mapLimit(
    names,
    async name =>
      (await client.send(new DescribeClusterCommand({ name }))).cluster!,
  );
}

/** Reads what Lambda functions poll. */
export const readEventSources = (ctx: RegionContext) =>
  all(
    paginateListEventSourceMappings(
      { client: new LambdaClient(ctx.config) },
      {},
    ),
    page => page.EventSourceMappings,
  );

/** The keys here, for resources that are encrypted with them. */
export interface Keys {
  customer: KeyMetadata[];
  aliases: ReadonlyMap<string, string>;
  /** From a key's id, ARN or alias. Undefined for the ones AWS manages. */
  ref(key?: string): ExternalRef | undefined;
}

/** Reads the KMS keys, and leaves out the ones AWS manages. */
export async function readKeys(ctx: RegionContext): Promise<Keys> {
  const client = new KMSClient(ctx.config);
  const [listed, aliasList] = await Promise.all([
    all(paginateListKeys({ client }, {}), page => page.Keys),
    all(paginateListAliases({ client }, {}), page => page.Aliases),
  ]);
  const described = await mapLimit(
    listed,
    async key =>
      (
        await client.send(new DescribeKeyCommand({ KeyId: key.KeyId }))
      ).KeyMetadata!,
  );
  const customer = described.filter(
    k =>
      k.KeyManager === 'CUSTOMER' &&
      !['PendingDeletion', 'PendingReplicaDeletion'].includes(k.KeyState ?? ''),
  );
  const arns = new Map(customer.map(k => [k.KeyId!, k.Arn!]));
  const known = new Set(described.map(k => k.Arn!));
  const targets = new Map(
    aliasList.map(a => [a.AliasName!, a.TargetKeyId ?? '']),
  );
  const aliases = new Map<string, string>();
  for (const { AliasName, TargetKeyId } of aliasList) {
    if (TargetKeyId && !aliases.has(TargetKeyId)) {
      aliases.set(TargetKeyId, AliasName!.replace(/^alias\//, ''));
    }
  }
  return {
    customer,
    aliases,
    ref(key) {
      if (!key) return undefined;
      // A key of another account, which that account's scan finds.
      if (key.includes(':key/') && !known.has(key)) return ref(key);
      const alias = /(?:^|:)(alias\/.+)$/.exec(key)?.[1];
      return ref(arns.get(alias ? targets.get(alias) ?? '' : lastSegment(key)));
    },
  };
}

const keys: Scanner = async ctx => {
  const client = new KMSClient(ctx.config);
  const { customer, aliases } = await ctx.keys();
  return mapLimit(customer, async key => {
    // Only symmetric keys whose material AWS made can rotate by themselves.
    const canRotate =
      key.KeySpec === 'SYMMETRIC_DEFAULT' &&
      key.Origin === 'AWS_KMS' &&
      key.KeyState === 'Enabled';
    const status = canRotate
      ? await client.send(new GetKeyRotationStatusCommand({ KeyId: key.KeyId }))
      : undefined;
    return {
      type: 'key',
      externalId: key.Arn!,
      name: aliases.get(key.KeyId!) ?? key.KeyId!,
      spec: {
        purpose: {
          ENCRYPT_DECRYPT: 'encrypt',
          SIGN_VERIFY: 'sign',
          GENERATE_VERIFY_MAC: 'mac',
        }[key.KeyUsage as string],
        // KMS keeps its keys in HSMs, but not those of external key stores.
        protection: key.Origin === 'EXTERNAL_KEY_STORE' ? undefined : 'hsm',
        rotation: status?.KeyRotationEnabled
          ? {
              enabled: true,
              ...(status.RotationPeriodInDays
                ? { interval: `${status.RotationPeriodInDays}d` }
                : {}),
            }
          : undefined,
      },
    };
  });
};

const rds: Scanner = async ctx => {
  const client = new RDSClient(ctx.config);
  const [clusters, instances, networks] = await Promise.all([
    all(paginateDescribeDBClusters({ client }, {}), page => page.DBClusters),
    all(paginateDescribeDBInstances({ client }, {}), page => page.DBInstances),
    ctx.networks(),
  ]);
  // The cluster stands for its instances, which may come and go.
  const single = instances.filter(i => !i.DBClusterIdentifier);
  return [
    ...clusters.map(c => ({
      type: 'database' as const,
      externalId: c.DBClusterArn!,
      name: c.DBClusterIdentifier!,
      spec: {
        engine: c.Engine,
        engineVersion: minorVersion(c.EngineVersion),
        tier: c.DBClusterInstanceClass,
        highAvailability: c.MultiAZ ?? false,
        endpoint: c.Endpoint,
      },
      tags: toTags(c.TagList),
    })),
    ...single.map(i => ({
      type: 'database' as const,
      externalId: i.DBInstanceArn!,
      name: i.DBInstanceIdentifier!,
      spec: {
        engine: i.Engine,
        engineVersion: minorVersion(i.EngineVersion),
        tier: i.DBInstanceClass,
        highAvailability: i.MultiAZ ?? false,
        endpoint: i.Endpoint?.Address,
      },
      references: refs({
        network: networks.network(i.DBSubnetGroup?.VpcId),
        subnets: i.DBSubnetGroup?.Subnets?.map(s =>
          networks.subnet(s.SubnetIdentifier),
        ),
      }),
      tags: toTags(i.TagList),
    })),
  ];
};

const dynamodb: Scanner = async ctx => {
  const client = new DynamoDBClient(ctx.config);
  const names = await all(
    paginateListTables({ client }, {}),
    page => page.TableNames,
  );
  return mapLimit(names, async TableName => {
    const { Table } = await client.send(
      new DescribeTableCommand({ TableName }),
    );
    return {
      type: 'database',
      externalId: Table!.TableArn!,
      name: TableName,
      spec: { engine: 'dynamodb' },
    };
  });
};

const databases: Scanner = async ctx =>
  (await Promise.all([rds(ctx), dynamodb(ctx)])).flat();

const caches: Scanner = async ctx => {
  const client = new ElastiCacheClient(ctx.config);
  const [groups, clusters, serverless] = await Promise.all([
    all(
      paginateDescribeReplicationGroups({ client }, {}),
      page => page.ReplicationGroups,
    ),
    all(
      paginateDescribeCacheClusters({ client }, {}),
      page => page.CacheClusters,
    ),
    all(
      paginateDescribeServerlessCaches({ client }, {}),
      page => page.ServerlessCaches,
    ),
  ]);
  return [
    ...groups.map(g => {
      const member = clusters.find(
        c => c.ReplicationGroupId === g.ReplicationGroupId,
      );
      return {
        type: 'cache' as const,
        externalId: g.ARN!,
        name: g.ReplicationGroupId!,
        spec: {
          engine: g.Engine ?? member?.Engine,
          engineVersion: minorVersion(member?.EngineVersion),
          tier: g.CacheNodeType,
          endpoint: (
            g.ConfigurationEndpoint ?? g.NodeGroups?.[0]?.PrimaryEndpoint
          )?.Address,
        },
      };
    }),
    ...clusters
      .filter(c => !c.ReplicationGroupId)
      .map(c => ({
        type: 'cache' as const,
        externalId: c.ARN!,
        name: c.CacheClusterId!,
        spec: {
          engine: c.Engine,
          engineVersion: minorVersion(c.EngineVersion),
          tier: c.CacheNodeType,
          endpoint: c.ConfigurationEndpoint?.Address,
        },
      })),
    ...serverless.map(c => ({
      type: 'cache' as const,
      externalId: c.ARN!,
      name: c.ServerlessCacheName!,
      spec: {
        engine: c.Engine,
        engineVersion: c.MajorEngineVersion,
        tier: 'serverless',
        endpoint: c.Endpoint?.Address,
      },
    })),
  ];
};

const queues: Scanner = async ctx => {
  const client = new SQSClient(ctx.config);
  const urls = await all(
    // Without a page size, SQS returns only the first 1000.
    paginateListQueues({ client }, { MaxResults: 1000 }),
    page => page.QueueUrls,
  );
  const found = await mapLimit(urls, async (QueueUrl): Promise<Found[]> => {
    const result = await unlessError(
      client.send(
        new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ['All'] }),
      ),
      // Deleted queues are listed for up to a minute.
      'QueueDoesNotExist',
      'AWS.SimpleQueueService.NonExistentQueue',
    );
    const attributes = result?.Attributes;
    if (!attributes) return [];
    const redrive = attributes.RedrivePolicy
      ? JSON.parse(attributes.RedrivePolicy)
      : {};
    return [
      {
        type: 'queue',
        externalId: attributes.QueueArn!,
        name: lastSegment(QueueUrl),
        spec: { fifo: attributes.FifoQueue === 'true', url: QueueUrl },
        references: refs({ deadLetterQueue: ref(redrive.deadLetterTargetArn) }),
      },
    ];
  });
  return found.flat();
};

const topics: Scanner = async ctx => {
  const client = new SNSClient(ctx.config);
  const [listed, subscriptions] = await Promise.all([
    all(paginateListTopics({ client }, {}), page => page.Topics),
    all(paginateListSubscriptions({ client }, {}), page => page.Subscriptions),
  ]);
  return listed.map(({ TopicArn }) => ({
    type: 'topic',
    externalId: TopicArn!,
    name: TopicArn!.split(':').pop()!,
    references: refs({
      subscribers: subscriptions
        .filter(s => s.TopicArn === TopicArn)
        .map(({ Protocol, Endpoint }) => {
          if (Protocol === 'sqs') return ref(Endpoint);
          if (Protocol === 'lambda') return ref(functionArn(Endpoint!));
          return undefined; // e.g. email, which isn't a resource
        }),
    }),
  }));
};

const eksClusters: Scanner = async ctx => {
  const listed = await ctx.eksClusters();
  if (!listed.length) return [];
  const networks = await ctx.networks();
  return listed.map(cluster => {
    const vpc = cluster.resourcesVpcConfig;
    return {
      type: 'cluster',
      externalId: cluster.arn!,
      name: cluster.name!,
      spec: {
        kubernetesVersion: cluster.version,
        endpoint: cluster.endpoint,
      },
      references: refs({
        network: networks.network(vpc?.vpcId),
        subnets: vpc?.subnetIds?.map(networks.subnet),
      }),
      tags: cluster.tags,
    };
  });
};

const clusters: Scanner = async ctx =>
  (await Promise.all([eksClusters(ctx), ecsClusters(ctx)])).flat();

const functions: Scanner = async ctx => {
  const client = new LambdaClient(ctx.config);
  const [listed, sources, networks] = await Promise.all([
    all(paginateListFunctions({ client }, {}), page => page.Functions),
    ctx.eventSources(),
    ctx.networks(),
  ]);
  return listed.map(f => ({
    type: 'function',
    externalId: f.FunctionArn!,
    name: f.FunctionName!,
    // Functions from a container image have no runtime.
    spec: { runtime: f.Runtime ?? f.PackageType?.toLowerCase() },
    references: refs({
      triggers: sources
        .filter(
          s => s.FunctionArn && functionArn(s.FunctionArn) === f.FunctionArn,
        )
        .map(({ EventSourceArn }) =>
          // Streams list their consumers instead. A table's stream is its table.
          /:(sqs|dynamodb):/.test(EventSourceArn ?? '')
            ? ref(EventSourceArn!.replace(/\/stream\/.*$/, ''))
            : undefined,
        ),
      identity: ctx.types.has('identity') ? ref(f.Role) : undefined,
      network: networks.network(f.VpcConfig?.VpcId),
      subnets: f.VpcConfig?.SubnetIds?.map(networks.subnet),
    }),
  }));
};

const registries: Scanner = async ctx => {
  const client = new ECRClient(ctx.config);
  const repositories = await all(
    paginateDescribeRepositories({ client }, {}),
    page => page.repositories,
  );
  return repositories.map(r => ({
    type: 'registry',
    externalId: r.repositoryArn!,
    name: r.repositoryName!,
    spec: { format: 'docker', url: r.repositoryUri, visibility: 'private' },
  }));
};

const certificates: Scanner = async ctx => {
  const client = new ACMClient(ctx.config);
  const listed = await all(
    paginateListCertificates(
      { client },
      // By default, ACM leaves out every key type but two.
      { Includes: { keyTypes: Object.values(KeyAlgorithm) } },
    ),
    page => page.CertificateSummaryList,
  );
  return mapLimit(listed, async ({ CertificateArn }) => {
    const { Certificate: c } = await client.send(
      new DescribeCertificateCommand({ CertificateArn }),
    );
    const autoRenew = c!.Type === 'AMAZON_ISSUED';
    return {
      type: 'certificate',
      externalId: CertificateArn!,
      name: c!.DomainName ?? lastSegment(CertificateArn!),
      spec: {
        domains: nonEmpty(
          [
            ...new Set([
              ...(c!.DomainName ? [c!.DomainName] : []),
              ...(c!.SubjectAlternativeNames ?? []),
            ]),
          ].sort(),
        ),
        issuer: c!.Issuer || undefined,
        autoRenew,
        // Renewals would keep changing it.
        expiresAt: autoRenew ? undefined : c!.NotAfter?.toISOString(),
      },
    };
  });
};

const loadBalancers: Scanner = async ctx => {
  const client = new ElasticLoadBalancingV2Client(ctx.config);
  const [listed, groups] = await Promise.all([
    ctx.loadBalancers(),
    all(
      paginateDescribeTargetGroups({ client }, {}),
      page => page.TargetGroups,
    ),
  ]);
  if (!listed.length) return [];
  const networks = await ctx.networks();

  const targetsOf = async (group: TargetGroup) => {
    const type = group.TargetType;
    const known =
      type === 'lambda' ||
      type === 'alb' ||
      (type === 'instance' && ctx.types.has('vm'));
    if (!known || !group.LoadBalancerArns?.length) return [];
    const { TargetHealthDescriptions } = await client.send(
      new DescribeTargetHealthCommand({ TargetGroupArn: group.TargetGroupArn }),
    );
    return (TargetHealthDescriptions ?? []).flatMap(({ Target }) => {
      if (!Target?.Id) return [];
      if (type === 'lambda') return [functionArn(Target.Id)];
      return type === 'alb'
        ? [Target.Id]
        : [`${ctx.arn('ec2')}:instance/${Target.Id}`];
    });
  };
  const targets = new Map<string, string[]>();
  await mapLimit(groups, async group => {
    const ids = await targetsOf(group);
    for (const arn of group.LoadBalancerArns ?? []) {
      targets.set(arn, [...(targets.get(arn) ?? []), ...ids]);
    }
  });

  return listed.map(lb => ({
    type: 'load-balancer',
    externalId: lb.LoadBalancerArn!,
    name: lb.LoadBalancerName!,
    spec: {
      scheme: lb.Scheme === 'internal' ? 'internal' : 'external',
      layer: lb.Type === 'application' ? 'l7' : 'l4',
      dnsName: lb.DNSName,
    },
    references: refs({
      targets: targets.get(lb.LoadBalancerArn!)?.map(id => ref(id)),
      network: networks.network(lb.VpcId),
      subnets: lb.AvailabilityZones?.map(z => networks.subnet(z.SubnetId)),
    }),
  }));
};

const secrets: Scanner = async ctx => {
  const client = new SecretsManagerClient(ctx.config);
  const [listed, kms] = await Promise.all([
    all(paginateListSecrets({ client }, {}), page => page.SecretList),
    ctx.keys(),
  ]);
  return (
    listed
      // Services such as RDS make these for themselves.
      .filter(s => !s.OwningService)
      .map(s => {
        const days = s.RotationRules?.AutomaticallyAfterDays;
        return {
          type: 'secret',
          externalId: s.ARN!,
          name: s.Name!,
          spec: {
            rotation: s.RotationEnabled
              ? { enabled: true, ...(days ? { interval: `${days}d` } : {}) }
              : undefined,
          },
          references: refs({ encryptionKey: kms.ref(s.KmsKeyId) }),
          tags: toTags(s.Tags),
        };
      })
  );
};

const vms: Scanner = async ctx => {
  const [instances, networks] = await Promise.all([
    ctx.instances(),
    ctx.networks(),
  ]);
  return instances.map(i => {
    const tags = toTags(i.Tags);
    return {
      type: 'vm',
      externalId: `${ctx.arn('ec2')}:instance/${i.InstanceId}`,
      name: tags.Name || i.InstanceId!,
      spec: {
        machineType: i.InstanceType,
        image: i.ImageId,
        zone: i.Placement?.AvailabilityZone,
      },
      references: refs({
        network: networks.network(i.VpcId),
        subnet: networks.subnet(i.SubnetId),
      }),
      tags,
    };
  });
};

const networkType =
  (type: 'network' | 'subnet'): Scanner =>
  async ctx =>
    (await ctx.networks()).found.filter(r => r.type === type);

/** What finds each type that is in a region. */
export const REGIONAL_SCANNERS: Partial<Record<Found['type'], Scanner>> = {
  network: networkType('network'),
  subnet: networkType('subnet'),
  database: databases,
  cache: caches,
  queue: queues,
  topic: topics,
  cluster: clusters,
  function: functions,
  registry: registries,
  certificate: certificates,
  'load-balancer': loadBalancers,
  secret: secrets,
  key: keys,
  vm: vms,
  gateway: gateways,
  firewall: firewalls,
  'private-endpoint': privateEndpoints,
  'api-gateway': apiGateways,
  stream: streams,
  'container-service': containerServices,
  warehouse: warehouses,
  filesystem: filesystems,
};

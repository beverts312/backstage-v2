import {
  AppRunnerClient,
  DescribeServiceCommand,
  paginateListServices as paginateListAppRunnerServices,
} from '@aws-sdk/client-apprunner';
import {
  DescribeClustersCommand,
  DescribeServicesCommand,
  DescribeTaskDefinitionCommand,
  ECSClient,
  paginateListClusters,
  paginateListServices,
} from '@aws-sdk/client-ecs';
import {
  EFSClient,
  FileSystemDescription,
  paginateDescribeFileSystems,
  paginateDescribeMountTargets,
} from '@aws-sdk/client-efs';
import {
  FSxClient,
  FileSystem,
  paginateDescribeFileSystems as paginateDescribeFsx,
} from '@aws-sdk/client-fsx';
import {
  KafkaClient,
  paginateListClustersV2,
  paginateListTopics,
} from '@aws-sdk/client-kafka';
import {
  DescribeStreamSummaryCommand,
  KinesisClient,
  paginateListStreams,
} from '@aws-sdk/client-kinesis';
import {
  RedshiftClient,
  paginateDescribeClusters,
} from '@aws-sdk/client-redshift';
import {
  RedshiftServerlessClient,
  paginateListNamespaces,
  paginateListWorkgroups,
} from '@aws-sdk/client-redshift-serverless';
import { imageRepository } from '@beverts312/backstage-plugin-cloud-resources-import';
import type { RegionContext, Scanner } from './regional';
import {
  Found,
  all,
  functionArn,
  lastSegment,
  mapLimit,
  ref,
  refs,
  toTags,
  unlessError,
} from './util';

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

/** The functions that read a stream, or a topic of a Kafka cluster. */
async function readConsumers(ctx: RegionContext) {
  const sources = await ctx.eventSources();
  return (arn: string, topic?: string) =>
    sources
      .filter(
        s =>
          // Kinesis consumers with their own throughput add to the ARN.
          s.EventSourceArn?.replace(/\/consumer\/.*$/, '') === arn &&
          (topic === undefined || s.Topics?.includes(topic)),
      )
      .map(s => ref(s.FunctionArn && functionArn(s.FunctionArn)));
}

const kinesis: Scanner = async ctx => {
  const client = new KinesisClient(ctx.config);
  const names = await all(
    paginateListStreams({ client }, {}),
    page => page.StreamNames,
  );
  if (!names.length) return [];
  const [consumers, keys] = await Promise.all([readConsumers(ctx), ctx.keys()]);
  const found = await mapLimit(names, async (StreamName): Promise<Found[]> => {
    const { StreamDescriptionSummary: stream } = await client.send(
      new DescribeStreamSummaryCommand({ StreamName }),
    );
    if (stream!.StreamStatus === 'DELETING') return [];
    const hours = stream!.RetentionPeriodHours;
    return [
      {
        type: 'stream',
        externalId: stream!.StreamARN!,
        name: StreamName,
        spec: {
          engine: 'kinesis',
          // On-demand streams get and lose shards by themselves.
          partitions:
            stream!.StreamModeDetails?.StreamMode === 'ON_DEMAND'
              ? undefined
              : stream!.OpenShardCount,
          retention:
            hours && (hours % 24 === 0 ? `${hours / 24}d` : `${hours}h`),
        },
        references: refs({
          consumers: consumers(stream!.StreamARN!),
          encryptionKey: keys.ref(stream!.KeyId),
        }),
      },
    ];
  });
  return found.flat();
};

/** MSK lists topics from Kafka 3.6. */
const canListTopics = (version?: string) => {
  const [major, minor] = (version ?? '').split('.').map(Number);
  return !(major < 3 || (major === 3 && minor < 6));
};

const kafka: Scanner = async ctx => {
  const client = new KafkaClient(ctx.config);
  const clusters = (
    await all(
      paginateListClustersV2({ client }, {}),
      page => page.ClusterInfoList,
    )
  ).filter(c => c.State !== 'DELETING');
  if (!clusters.length) return [];
  const [consumers, keys] = await Promise.all([readConsumers(ctx), ctx.keys()]);
  const found = await mapLimit(clusters, async (cluster): Promise<Found[]> => {
    const arn = cluster.ClusterArn!;
    const { EncryptionInfo, CurrentBrokerSoftwareInfo } =
      cluster.Provisioned ?? {};
    const listable =
      cluster.ClusterType === 'PROVISIONED' &&
      cluster.State !== 'CREATING' &&
      cluster.State !== 'FAILED' &&
      canListTopics(CurrentBrokerSoftwareInfo?.KafkaVersion);
    const topics = listable
      ? await unlessError(
          all(
            paginateListTopics({ client }, { ClusterArn: arn }),
            page => page.Topics,
          ),
          // Some kinds of clusters don't support it.
          'BadRequestException',
        )
      : undefined;
    const encryptionKey = keys.ref(
      EncryptionInfo?.EncryptionAtRest?.DataVolumeKMSKeyId,
    );
    return [
      {
        type: 'stream',
        externalId: arn,
        name: cluster.ClusterName!,
        spec: { engine: 'kafka' },
        references: refs({
          // With topics, those say who reads them.
          consumers: topics?.length ? undefined : consumers(arn),
          encryptionKey,
        }),
        tags: cluster.Tags,
      },
      ...(topics ?? [])
        .filter(t => !t.TopicName!.startsWith('__')) // Kafka's own
        .map(t => ({
          type: 'stream' as const,
          externalId: t.TopicArn!,
          name: `${cluster.ClusterName}-${t.TopicName}`,
          spec: { engine: 'kafka', partitions: t.PartitionCount },
          references: refs({
            consumers: consumers(arn, t.TopicName),
            encryptionKey,
          }),
        })),
    ];
  });
  return found.flat();
};

/** Kinesis data streams, and MSK clusters and their topics. */
export const streams: Scanner = async ctx =>
  (await Promise.all([kinesis(ctx), kafka(ctx)])).flat();

const listEcsClusters = (client: ECSClient) =>
  all(paginateListClusters({ client }, {}), page => page.clusterArns);

/** ECS clusters, for the services in them to refer to. */
export const ecsClusters: Scanner = async ctx => {
  const client = new ECSClient(ctx.config);
  const arns = await listEcsClusters(client);
  const pages = await mapLimit(chunks(arns, 100), clusters =>
    client.send(new DescribeClustersCommand({ clusters, include: ['TAGS'] })),
  );
  return pages
    .flatMap(page => page.clusters ?? [])
    .filter(c => c.status !== 'INACTIVE') // deleted, but still listed
    .map(c => ({
      type: 'cluster',
      externalId: c.clusterArn!,
      name: c.clusterName!,
      tags: Object.fromEntries(
        (c.tags ?? []).map(t => [t.key!, t.value ?? '']),
      ),
    }));
};

const ecsServices: Scanner = async ctx => {
  const client = new ECSClient(ctx.config);
  const clusterArns = await listEcsClusters(client);
  const listed = await mapLimit(clusterArns, async cluster => {
    const arns = await all(
      paginateListServices({ client }, { cluster, maxResults: 100 }),
      page => page.serviceArns,
    );
    // The most that one request may ask for.
    return chunks(arns, 10).map(services => ({ cluster, services }));
  });
  const pages = await mapLimit(listed.flat(), input =>
    client.send(new DescribeServicesCommand({ ...input, include: ['TAGS'] })),
  );
  const services = pages
    .flatMap(page => page.services ?? [])
    .filter(s => s.status === 'ACTIVE');
  if (!services.length) return [];
  const networks = await ctx.networks();
  return mapLimit(services, async s => {
    const { taskDefinition: task } = s.taskDefinition
      ? await client.send(
          new DescribeTaskDefinitionCommand({
            taskDefinition: s.taskDefinition,
          }),
        )
      : { taskDefinition: undefined };
    // Sidecars often come along, so prefer the one that serves traffic.
    const serving = s.loadBalancers?.[0]?.containerName;
    const containers = task?.containerDefinitions ?? [];
    const main =
      containers.find(c => serving && c.name === serving) ??
      containers.find(c => c.essential !== false);
    return {
      type: 'container-service',
      externalId: s.serviceArn!,
      name: s.serviceName!,
      spec: { image: imageRepository(main?.image) },
      references: refs({
        cluster: ctx.types.has('cluster') ? ref(s.clusterArn) : undefined,
        subnets: s.networkConfiguration?.awsvpcConfiguration?.subnets?.map(
          networks.subnet,
        ),
        identity: ctx.types.has('identity')
          ? ref(task?.taskRoleArn)
          : undefined,
      }),
      tags: Object.fromEntries(
        (s.tags ?? []).map(t => [t.key!, t.value ?? '']),
      ),
    };
  });
};

/**
 * Where App Runner is. It isn't in every region that is on by default, and
 * calling it elsewhere fails like a network problem would.
 */
const APP_RUNNER_REGIONS = new Set([
  'ap-northeast-1',
  'ap-south-1',
  'ap-southeast-1',
  'ap-southeast-2',
  'eu-central-1',
  'eu-west-1',
  'eu-west-2',
  'eu-west-3',
  'us-east-1',
  'us-east-2',
  'us-west-2',
]);

const appRunnerServices: Scanner = async ctx => {
  if (!APP_RUNNER_REGIONS.has(ctx.config.region)) return [];
  const client = new AppRunnerClient(ctx.config);
  const listed = await all(
    paginateListAppRunnerServices({ client }, {}),
    page => page.ServiceSummaryList,
  );
  return mapLimit(
    listed.filter(s => s.Status !== 'DELETED'),
    async ({ ServiceArn }) => {
      const { Service: s } = await client.send(
        new DescribeServiceCommand({ ServiceArn }),
      );
      return {
        type: 'container-service',
        externalId: ServiceArn!,
        name: s!.ServiceName!,
        spec: {
          // Services built from source have no image of their own.
          image: imageRepository(
            s!.SourceConfiguration?.ImageRepository?.ImageIdentifier,
          ),
        },
        references: refs({
          identity: ctx.types.has('identity')
            ? ref(s!.InstanceConfiguration?.InstanceRoleArn)
            : undefined,
        }),
      };
    },
  );
};

/** Services of ECS and App Runner. */
export const containerServices: Scanner = async ctx =>
  (await Promise.all([ecsServices(ctx), appRunnerServices(ctx)])).flat();

/** Redshift clusters, and the workgroups of Redshift Serverless. */
export const warehouses: Scanner = async ctx => {
  const redshift = new RedshiftClient(ctx.config);
  const serverless = new RedshiftServerlessClient(ctx.config);
  const [clusters, workgroups, namespaces] = await Promise.all([
    all(
      paginateDescribeClusters({ client: redshift }, {}),
      page => page.Clusters,
    ),
    all(
      paginateListWorkgroups({ client: serverless }, {}),
      page => page.workgroups,
    ),
    all(
      paginateListNamespaces({ client: serverless }, {}),
      page => page.namespaces,
    ),
  ]);
  if (!clusters.length && !workgroups.length) return [];
  const [networks, keys] = await Promise.all([ctx.networks(), ctx.keys()]);
  // A workgroup is compute; its namespace has the data and the key.
  const keyOf = new Map(namespaces.map(n => [n.namespaceName, n.kmsKeyId]));
  return [
    ...clusters
      .filter(c => c.ClusterStatus !== 'deleting')
      .map(c => ({
        type: 'warehouse' as const,
        externalId: `${ctx.arn('redshift')}:cluster:${c.ClusterIdentifier}`,
        name: c.ClusterIdentifier!,
        spec: { engine: 'redshift', endpoint: c.Endpoint?.Address },
        references: refs({
          encryptionKey: keys.ref(c.KmsKeyId),
          network: networks.network(c.VpcId),
        }),
        tags: toTags(c.Tags),
      })),
    ...workgroups
      .filter(w => w.status !== 'DELETING')
      .map(w => ({
        type: 'warehouse' as const,
        externalId: w.workgroupArn!,
        name: w.workgroupName!,
        spec: { engine: 'redshift', endpoint: w.endpoint?.address },
        references: refs({
          encryptionKey: keys.ref(keyOf.get(w.namespaceName)),
          subnets: w.subnetIds?.map(networks.subnet),
        }),
      })),
  ];
};

function efsThroughput(f: FileSystemDescription): string | undefined {
  return f.ThroughputMode === 'provisioned'
    ? `${f.ProvisionedThroughputInMibps} MiB/s`
    : f.ThroughputMode;
}

/** FSx measures some of them for each TiB of storage. */
function fsxThroughput(f: FileSystem): string | undefined {
  const total =
    f.WindowsConfiguration?.ThroughputCapacity ??
    f.OntapConfiguration?.ThroughputCapacity ??
    f.OpenZFSConfiguration?.ThroughputCapacity;
  if (total) return `${total} MB/s`;
  const perTib = f.LustreConfiguration?.PerUnitStorageThroughput;
  return perTib ? `${perTib} MB/s per TiB` : undefined;
}

const efs: Scanner = async ctx => {
  const client = new EFSClient(ctx.config);
  const listed = (
    await all(
      paginateDescribeFileSystems({ client }, {}),
      page => page.FileSystems,
    )
  ).filter(f => !['deleting', 'deleted'].includes(f.LifeCycleState ?? ''));
  if (!listed.length) return [];
  const [networks, keys] = await Promise.all([ctx.networks(), ctx.keys()]);
  return mapLimit(listed, async f => {
    const targets = await all(
      paginateDescribeMountTargets(
        { client },
        { FileSystemId: f.FileSystemId },
      ),
      page => page.MountTargets,
    );
    return {
      type: 'filesystem',
      externalId: f.FileSystemArn!,
      name: f.Name || f.FileSystemId!,
      spec: { protocol: 'nfs', throughput: efsThroughput(f) },
      references: refs({
        encryptionKey: keys.ref(f.KmsKeyId),
        network: targets.map(t => networks.network(t.VpcId)).find(Boolean),
        subnets: targets.map(t => networks.subnet(t.SubnetId)),
      }),
      tags: toTags(f.Tags),
    };
  });
};

const fsx: Scanner = async ctx => {
  if (!ctx.includeFsx) return [];
  const listed = (
    await all(
      paginateDescribeFsx({ client: new FSxClient(ctx.config) }, {}),
      page => page.FileSystems,
    )
  ).filter(f => f.Lifecycle !== 'DELETING');
  if (!listed.length) return [];
  const [networks, keys] = await Promise.all([ctx.networks(), ctx.keys()]);
  return listed.map(f => {
    const tags = toTags(f.Tags);
    return {
      type: 'filesystem',
      externalId: f.ResourceARN!,
      name: tags.Name || lastSegment(f.FileSystemId!),
      spec: {
        // Lustre has its own protocol, and ONTAP serves both.
        protocol: { WINDOWS: 'smb', OPENZFS: 'nfs' }[
          f.FileSystemType as string
        ],
        throughput: fsxThroughput(f),
      },
      references: refs({
        encryptionKey: keys.ref(f.KmsKeyId),
        network: networks.network(f.VpcId),
        subnets: f.SubnetIds?.map(networks.subnet),
      }),
      tags,
    };
  });
};

/** EFS file systems, and FSx ones when the source asks for them. */
export const filesystems: Scanner = async ctx =>
  (await Promise.all([efs(ctx), fsx(ctx)])).flat();

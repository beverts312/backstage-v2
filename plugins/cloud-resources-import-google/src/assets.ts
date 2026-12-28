import {
  DiscoveredReferences,
  DiscoveredResource,
  ExternalRef,
  FirewallRule,
  imageRepository,
  normalizeFirewallRules,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { Asset } from './client';
import { ResourceIds, lastSegment, regionOf } from './names';

/** An Apigee runtime. */
export const APIGEE = 'apigee.googleapis.com/Instance';

/** What an asset turns into. The provider adds the rest. */
export type MappedAsset = Pick<DiscoveredResource, 'name'> &
  Partial<
    Pick<
      DiscoveredResource,
      | 'type'
      | 'externalId'
      | 'account'
      | 'region'
      | 'spec'
      | 'references'
      | 'tags'
    >
  >;

/** What the mappers need to know about the rest of the scope. */
export interface ScopeIndex {
  ids: ResourceIds;
  /** What each Pub/Sub topic delivers to, by the topic's id. */
  subscribers: ReadonlyMap<string, ExternalRef[]>;
  /** The Cloud Run services that belong to a function, by id. */
  functionServices: ReadonlySet<string>;
  /** Whether service accounts are imported, so `identity` can resolve. */
  identities: boolean;
  /** The IP address of each reserved address, by its id. */
  addresses: ReadonlyMap<string, string>;
  /** The forwarding rule behind each service attachment, by its id. */
  attachments: ReadonlyMap<string, ExternalRef>;
  /** The machines that firewall rules can pick by tag or service account. */
  machines: Machine[];
}

/** VMs, or the nodes of a cluster. */
export interface Machine {
  id: string;
  /** The id of its network. */
  network?: string;
  tags: string[];
  serviceAccounts: string[];
}

type Mapper = (
  data: Record<string, any>,
  asset: Asset,
  index: ScopeIndex,
) => MappedAsset | undefined;

interface AssetMapping {
  type: DiscoveredResource['type'];
  /** Other types that the mapper can turn some of the assets into. */
  otherTypes?: DiscoveredResource['type'][];
  map: Mapper;
}

/** References without the ones that aren't set. */
function refs(
  fields: Record<string, ExternalRef | (ExternalRef | undefined)[] | undefined>,
): DiscoveredReferences {
  const result: DiscoveredReferences = {};
  for (const [field, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      const set = value.filter((ref): ref is ExternalRef => Boolean(ref));
      if (set.length) result[field] = set;
    } else if (value) {
      result[field] = value;
    }
  }
  return result;
}

const nonEmpty = <T>(values?: T[]) => (values?.length ? values : undefined);

/** `7776000s` → `90d`, or hours or seconds when it isn't whole days. */
export function interval(duration: string): string {
  const seconds = Number(duration.replace(/s$/, ''));
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  return `${seconds}s`;
}

const rotation = (period?: string) =>
  period ? { enabled: true, interval: interval(period) } : undefined;

/** `REDIS_7_0` → `7.0`, `POSTGRES_15` → `15`. */
const versionOf = (value?: string) =>
  nonEmpty(value?.split('_').slice(1))?.join('.');

const serviceAccount = (
  index: ScopeIndex,
  email?: string,
): ExternalRef | undefined =>
  index.identities && email?.includes('@')
    ? { externalId: lastSegment(email) }
    : undefined;

const topicRef = (ids: ResourceIds, name?: string) =>
  name?.includes('/topics/')
    ? ids.relative('pubsub.googleapis.com', name)
    : undefined;

const bucketRef = (name?: string): ExternalRef | undefined =>
  name ? { externalId: lastSegment(name) } : undefined;

const forwardingRule: Mapper = (data, _asset, { ids, attachments }) => {
  const target: string = data.target ?? '';
  // Private Service Connect shares this API.
  if (
    target.includes('/serviceAttachments/') ||
    ['all-apis', 'vpc-sc'].includes(target)
  ) {
    return {
      type: 'private-endpoint',
      name: data.name,
      references: refs({
        service: attachments.get(ids.compute(target)?.externalId ?? ''),
        subnet: ids.compute(data.subnetwork),
        network: ids.compute(data.network),
      }),
      tags: data.labels,
    };
  }
  // So do Classic VPN and forwarding to a single instance.
  if (/\/target(VpnGateways|Instances)\//.test(target)) {
    return undefined;
  }
  return {
    name: data.name,
    spec: {
      scheme: String(data.loadBalancingScheme ?? 'EXTERNAL').startsWith(
        'INTERNAL',
      )
        ? 'internal'
        : 'external',
      layer: /\/target(Http|Https|Grpc)Proxies\//.test(target) ? 'l7' : 'l4',
    },
    references: refs({
      network: ids.compute(data.network),
      subnets: [ids.compute(data.subnetwork)],
    }),
    tags: data.labels,
  };
};

const withPeers = (description: string | undefined, peers: string[]) =>
  [description, peers.length ? `(${peers.join('; ')})` : '']
    .filter(Boolean)
    .join(' ');

/** The model has no field for these, but they narrow what a rule allows. */
const peersOf = (word: string, kind: string, values?: string[]) =>
  values?.length ? [`${word} ${kind} ${[...values].sort().join(', ')}`] : [];

/** One rule for each protocol and port, as each has one of both. */
const eachPort = (
  base: FirewallRule,
  layers: { protocol?: string; ports?: string[] }[],
): FirewallRule[] =>
  layers.flatMap(({ protocol, ports }) =>
    (ports?.length ? ports : [undefined]).map(port => ({
      ...base,
      protocol,
      ports: port,
    })),
  );

const vpcFirewallRule: Mapper = (data, _asset, { ids, machines }) => {
  // GKE makes these, and makes them again whenever a cluster changes.
  if (/^(gke-.+-[0-9a-f]{8}-|k8s2?-)/.test(data.name)) return undefined;
  const egress = data.direction === 'EGRESS';
  const network = ids.compute(data.network);
  const tags: string[] = data.targetTags ?? [];
  const accounts: string[] = data.targetServiceAccounts ?? [];
  const isTarget = (machine: Machine) =>
    machine.network === network?.externalId &&
    (machine.tags.some(tag => tags.includes(tag)) ||
      machine.serviceAccounts.some(account => accounts.includes(account)));
  const base: FirewallRule = {
    direction: egress ? 'egress' : 'ingress',
    cidrBlocks: egress ? data.destinationRanges : data.sourceRanges,
    description: withPeers(data.description, [
      ...peersOf('from', 'tag', data.sourceTags),
      ...peersOf('from', 'service account', data.sourceServiceAccounts),
      ...peersOf('on', 'tag', tags),
      ...peersOf('on', 'service account', accounts),
    ]),
  };
  const layers = (list?: any[]) =>
    (list ?? []).map(l => ({ protocol: l.IPProtocol, ports: l.ports }));
  return {
    name: data.name,
    spec: {
      // A disabled rule is still there, but it does nothing.
      rules: data.disabled
        ? undefined
        : normalizeFirewallRules([
            ...eachPort({ ...base, action: 'allow' }, layers(data.allowed)),
            ...eachPort({ ...base, action: 'deny' }, layers(data.denied)),
          ]),
    },
    references: refs({
      network,
      appliesTo:
        tags.length || accounts.length
          ? machines.filter(isTarget).map(m => ({ externalId: m.id }))
          : [network],
    }),
  };
};

const firewallPolicy: Mapper = (data, _asset, { ids }) => {
  const rules = (data.rules ?? [])
    // The rest pass traffic on to the next policy, or to security profiles.
    .filter((r: any) => !r.disabled && ['allow', 'deny'].includes(r.action))
    .flatMap((r: any) => {
      const egress = r.direction === 'EGRESS';
      const { match = {} } = r;
      const side = egress ? 'dest' : 'src';
      const word = egress ? 'to' : 'from';
      return eachPort(
        {
          direction: egress ? 'egress' : 'ingress',
          action: r.action,
          cidrBlocks: match[`${side}IpRanges`],
          description: withPeers(r.description, [
            ...peersOf(word, 'domain', match[`${side}Fqdns`]),
            ...peersOf(word, 'country', match[`${side}RegionCodes`]),
            ...peersOf(word, 'address group', match[`${side}AddressGroups`]),
            ...peersOf(
              word,
              'threat list',
              match[`${side}ThreatIntelligences`],
            ),
            ...peersOf(
              word,
              'secure tag',
              match.srcSecureTags?.map((t: any) => t.name),
            ),
            ...peersOf('on', 'service account', r.targetServiceAccounts),
            ...peersOf(
              'on',
              'secure tag',
              r.targetSecureTags?.map((t: any) => t.name),
            ),
          ]),
        },
        (match.layer4Configs ?? []).map((l: any) => ({
          protocol: l.ipProtocol,
          ports: l.ports,
        })),
      );
    });
  const accountOf = (path?: string): ExternalRef | undefined => {
    const id = /(?:^|\/)((?:organizations|folders)\/\d+)$/.exec(
      path ?? '',
    )?.[1];
    return id ? { externalId: id } : undefined;
  };
  // Hierarchical policies belong to a folder or organization, not a project.
  const parent = accountOf(data.parent);
  return {
    // The name of a hierarchical policy is a number.
    name: data.shortName || data.displayName || data.name,
    ...(parent ? { account: parent } : {}),
    spec: { rules: normalizeFirewallRules(rules) },
    references: refs({
      appliesTo: (data.associations ?? []).map(
        (a: any) =>
          ids.compute(a.attachmentTarget) ?? accountOf(a.attachmentTarget),
      ),
    }),
  };
};

/** The subnet of a service that sends its traffic straight into a VPC. */
function directVpcSubnets(
  annotation: string | undefined,
  service: string,
  location: string | undefined,
  ids: ResourceIds,
): (ExternalRef | undefined)[] {
  if (!annotation) return [];
  let interfaces: { subnetwork?: string }[];
  try {
    interfaces = JSON.parse(annotation);
  } catch {
    return [];
  }
  return (Array.isArray(interfaces) ? interfaces : []).map(
    ({ subnetwork }) =>
      ids.compute(subnetwork) ??
      (subnetwork && location
        ? ids.compute(
            `projects/${ids.projectOf(
              service,
            )}/regions/${location}/subnetworks/${subnetwork}`,
          )
        : undefined),
  );
}

const SQL_ENGINES: Record<string, string> = {
  POSTGRES: 'postgres',
  MYSQL: 'mysql',
  SQLSERVER: 'sqlserver',
};

const KEY_PURPOSES: Record<string, string> = {
  ENCRYPT_DECRYPT: 'encrypt',
  RAW_ENCRYPT_DECRYPT: 'encrypt',
  ASYMMETRIC_DECRYPT: 'encrypt',
  ASYMMETRIC_SIGN: 'sign',
  MAC: 'mac',
};

/**
 * How each Cloud Asset Inventory type becomes a resource. A mapper returns
 * undefined for assets that shouldn't be imported.
 */
export const ASSET_MAPPINGS: Record<string, AssetMapping> = {
  'compute.googleapis.com/Network': {
    type: 'network',
    map: (data, _asset, { ids }) => ({
      name: data.name,
      references: refs({
        peers: (data.peerings ?? []).map((p: any) => ids.compute(p.network)),
      }),
    }),
  },
  'compute.googleapis.com/Subnetwork': {
    type: 'subnet',
    map: (data, asset, { ids }) => ({
      // Auto mode networks have a subnet of the same name in every region.
      name: `${data.name}-${regionOf(asset.resource?.location) ?? 'global'}`,
      spec: { cidrBlock: data.ipCidrRange },
      references: refs({ network: ids.compute(data.network) }),
    }),
  },
  'storage.googleapis.com/Bucket': {
    type: 'bucket',
    map: (data, asset, { ids }) => ({
      externalId: lastSegment(asset.name),
      name: data.name,
      spec: {
        versioning: data.versioning?.enabled ?? false,
        // Without enforcement, only the bucket's IAM policy and ACLs can tell.
        publicAccess:
          data.iamConfiguration?.publicAccessPrevention === 'enforced'
            ? false
            : undefined,
      },
      references: refs({
        encryptionKey: ids.key(data.encryption?.defaultKmsKeyName),
      }),
      tags: data.labels,
    }),
  },
  'sqladmin.googleapis.com/Instance': {
    type: 'database',
    map: (data, _asset, { ids }) => {
      const version: string = data.databaseVersion ?? '';
      return {
        name: data.name,
        region: data.region,
        spec: {
          engine: SQL_ENGINES[version.split('_')[0]],
          engineVersion: versionOf(version),
          tier: data.settings?.tier,
          highAvailability: data.settings?.availabilityType === 'REGIONAL',
        },
        references: refs({
          network: ids.compute(data.settings?.ipConfiguration?.privateNetwork),
        }),
        tags: data.settings?.userLabels,
      };
    },
  },
  'firestore.googleapis.com/Database': {
    type: 'database',
    map: (data, asset) => {
      const id = lastSegment(asset.name);
      return {
        name: id === '(default)' ? 'firestore' : id,
        region: regionOf(data.locationId ?? asset.resource?.location),
        spec: {
          engine: data.type === 'DATASTORE_MODE' ? 'datastore' : 'firestore',
        },
      };
    },
  },
  'spanner.googleapis.com/Instance': {
    type: 'database',
    map: data => ({
      name: lastSegment(data.name),
      // `regional-us-central1`; other configs span regions.
      region: /\/regional-([^/]+)$/.exec(data.config ?? '')?.[1],
      spec: { engine: 'spanner' },
      tags: data.labels,
    }),
  },
  'redis.googleapis.com/Instance': {
    type: 'cache',
    map: (data, _asset, { ids }) => ({
      name: lastSegment(data.name),
      spec: {
        engine: 'redis',
        engineVersion: versionOf(data.redisVersion),
        tier: data.tier?.toLowerCase(),
      },
      references: refs({ network: ids.compute(data.authorizedNetwork) }),
      tags: data.labels,
    }),
  },
  'memcache.googleapis.com/Instance': {
    type: 'cache',
    map: (data, _asset, { ids }) => ({
      name: lastSegment(data.name),
      spec: {
        engine: 'memcached',
        engineVersion: versionOf(data.memcacheVersion),
      },
      references: refs({ network: ids.compute(data.authorizedNetwork) }),
      tags: data.labels,
    }),
  },
  'pubsub.googleapis.com/Topic': {
    type: 'topic',
    map: (data, asset, { ids, subscribers }) => ({
      name: lastSegment(data.name),
      references: refs({
        subscribers: subscribers.get(ids.fromFullName(asset.name)),
      }),
      tags: data.labels,
    }),
  },
  'container.googleapis.com/Cluster': {
    type: 'cluster',
    map: (data, _asset, { ids }) => ({
      name: data.name,
      spec: {
        // Only the minor version: Google rolls out patches by itself.
        kubernetesVersion: /^\d+\.\d+/.exec(
          data.currentMasterVersion ?? '',
        )?.[0],
        endpoint: data.endpoint || undefined,
      },
      references: refs({
        network: ids.compute(data.networkConfig?.network),
        subnets: [ids.compute(data.networkConfig?.subnetwork)],
      }),
      tags: data.resourceLabels,
    }),
  },
  // First generation. Its events name the topic or bucket they come from.
  'cloudfunctions.googleapis.com/CloudFunction': {
    type: 'function',
    map: (data, _asset, index) => {
      const source: string | undefined = data.eventTrigger?.resource;
      return {
        name: lastSegment(data.name),
        spec: { runtime: data.runtime },
        references: refs({
          triggers: [
            topicRef(index.ids, source),
            source?.includes('/buckets/') ? bucketRef(source) : undefined,
          ],
          identity: serviceAccount(index, data.serviceAccountEmail),
        }),
        tags: data.labels,
      };
    },
  },
  // Second generation.
  'cloudfunctions.googleapis.com/Function': {
    type: 'function',
    map: (data, _asset, index) => {
      // The v2 API also returns first generation functions.
      if (data.environment === 'GEN_1') return undefined;
      const bucket = data.eventTrigger?.eventFilters?.find(
        (f: any) => f.attribute === 'bucket',
      )?.value;
      return {
        name: lastSegment(data.name),
        spec: { runtime: data.buildConfig?.runtime },
        references: refs({
          triggers: [
            topicRef(index.ids, data.eventTrigger?.pubsubTopic),
            bucketRef(bucket),
          ],
          identity: serviceAccount(
            index,
            data.serviceConfig?.serviceAccountEmail,
          ),
        }),
        tags: data.labels,
      };
    },
  },
  'run.googleapis.com/Service': {
    type: 'container-service',
    map: (data, asset, index) => {
      if (index.functionServices.has(index.ids.fromFullName(asset.name))) {
        return undefined;
      }
      const spec = data.spec?.template?.spec;
      return {
        name: lastSegment(asset.name),
        spec: { image: imageRepository(spec?.containers?.[0]?.image) },
        references: refs({
          subnets: directVpcSubnets(
            data.spec?.template?.metadata?.annotations?.[
              'run.googleapis.com/network-interfaces'
            ],
            asset.name,
            regionOf(asset.resource?.location),
            index.ids,
          ),
          identity: serviceAccount(index, spec?.serviceAccountName),
        }),
        tags: data.metadata?.labels,
      };
    },
  },
  'artifactregistry.googleapis.com/Repository': {
    type: 'registry',
    map: (data, asset, { ids }) => {
      const name = lastSegment(data.name);
      const format = data.format?.toLowerCase();
      const location = asset.resource?.location;
      const project = ids.projectOf(asset.name);
      return {
        name,
        spec: {
          format,
          url:
            format && location && project
              ? `${location}-${format}.pkg.dev/${project}/${name}`
              : undefined,
        },
        tags: data.labels,
      };
    },
  },
  'dns.googleapis.com/ManagedZone': {
    type: 'dns-zone',
    map: data => ({
      name: data.name,
      spec: {
        domain: data.dnsName?.replace(/\.$/, '') || undefined,
        visibility:
          data.visibility?.toLowerCase() === 'private' ? 'private' : 'public',
        nameservers: nonEmpty(
          data.nameServers?.map((n: string) => n.replace(/\.$/, '')).sort(),
        ),
      },
      tags: data.labels,
    }),
  },
  'compute.googleapis.com/SslCertificate': {
    type: 'certificate',
    map: data => {
      const managed = data.type === 'MANAGED';
      return {
        name: data.name,
        spec: {
          domains: nonEmpty(
            managed ? data.managed?.domains : data.subjectAlternativeNames,
          ),
          autoRenew: managed,
          // Google renews managed ones, so their date would keep changing.
          expiresAt: managed ? undefined : data.expireTime,
        },
      };
    },
  },
  'certificatemanager.googleapis.com/Certificate': {
    type: 'certificate',
    map: data => ({
      name: lastSegment(data.name),
      spec: {
        domains: nonEmpty(data.managed?.domains ?? data.sanDnsnames),
        autoRenew: Boolean(data.managed),
        expiresAt: data.managed ? undefined : data.expireTime,
      },
      tags: data.labels,
    }),
  },
  'compute.googleapis.com/ForwardingRule': {
    type: 'load-balancer',
    otherTypes: ['private-endpoint'],
    map: forwardingRule,
  },
  'compute.googleapis.com/GlobalForwardingRule': {
    type: 'load-balancer',
    otherTypes: ['private-endpoint'],
    map: forwardingRule,
  },
  'secretmanager.googleapis.com/Secret': {
    type: 'secret',
    map: (data, _asset, { ids }) => ({
      name: lastSegment(data.name),
      spec: { rotation: rotation(data.rotation?.rotationPeriod) },
      references: refs({
        encryptionKey: ids.key(
          data.replication?.automatic?.customerManagedEncryption?.kmsKeyName,
        ),
      }),
      tags: data.labels,
    }),
  },
  'cloudkms.googleapis.com/CryptoKey': {
    type: 'key',
    map: data => {
      const level = data.versionTemplate?.protectionLevel;
      return {
        name: lastSegment(data.name),
        spec: {
          purpose: KEY_PURPOSES[data.purpose],
          protection: ['SOFTWARE', 'HSM'].includes(level)
            ? level.toLowerCase()
            : undefined,
          rotation: rotation(data.rotationPeriod),
        },
        tags: data.labels,
      };
    },
  },
  'compute.googleapis.com/Router': {
    type: 'gateway',
    map: (data, _asset, { ids, addresses }) => {
      const nats: any[] = data.nats ?? [];
      return {
        name: data.name,
        spec: {
          // Cloud NAT is a setting of a router, not a resource. The model has
          // no word for a router without it.
          gatewayType: nats.length ? 'nat' : undefined,
          // Without the ones that Google picks, which come and go.
          publicIps: nonEmpty(
            nats
              .flatMap(nat => nat.natIps ?? [])
              .flatMap(
                url => addresses.get(ids.compute(url)?.externalId ?? '') ?? [],
              )
              .sort(),
          ),
        },
        references: refs({ networks: [ids.compute(data.network)] }),
      };
    },
  },
  'compute.googleapis.com/VpnGateway': {
    type: 'gateway',
    map: (data, _asset, { ids }) => ({
      name: data.name,
      spec: {
        gatewayType: 'vpn',
        publicIps: nonEmpty(
          (data.vpnInterfaces ?? [])
            .flatMap((i: any) => i.ipAddress ?? [])
            .sort(),
        ),
      },
      references: refs({ networks: [ids.compute(data.network)] }),
      tags: data.labels,
    }),
  },
  'compute.googleapis.com/TargetVpnGateway': {
    type: 'gateway',
    map: (data, _asset, { ids }) => ({
      name: data.name,
      spec: { gatewayType: 'vpn' },
      references: refs({ networks: [ids.compute(data.network)] }),
      tags: data.labels,
    }),
  },
  'compute.googleapis.com/Firewall': {
    type: 'firewall',
    map: vpcFirewallRule,
  },
  'compute.googleapis.com/FirewallPolicy': {
    type: 'firewall',
    map: firewallPolicy,
  },
  'compute.googleapis.com/NetworkFirewallPolicy': {
    type: 'firewall',
    map: firewallPolicy,
  },
  'compute.googleapis.com/RegionNetworkFirewallPolicy': {
    type: 'firewall',
    map: firewallPolicy,
  },
  'apigateway.googleapis.com/Gateway': {
    type: 'api-gateway',
    map: data => ({
      name: lastSegment(data.name),
      spec: {
        protocol: 'http',
        endpoint: data.defaultHostname
          ? `https://${data.defaultHostname}`
          : undefined,
      },
      tags: data.labels,
    }),
  },
  // Only for sources with `includeApigee`.
  [APIGEE]: {
    type: 'api-gateway',
    map: data => ({
      name: lastSegment(data.name),
      region: regionOf(data.location),
      spec: { protocol: 'http' },
    }),
  },
  'managedkafka.googleapis.com/Cluster': {
    type: 'stream',
    map: (data, _asset, { ids }) => ({
      name: lastSegment(data.name),
      spec: { engine: 'kafka' },
      references: refs({ encryptionKey: ids.key(data.gcpConfig?.kmsKey) }),
      tags: data.labels,
    }),
  },
  'managedkafka.googleapis.com/Topic': {
    type: 'stream',
    map: (data, asset) => {
      const name = lastSegment(asset.name);
      if (name.startsWith('__')) return undefined; // Kafka's own
      const cluster = /\/clusters\/([^/]+)\//.exec(asset.name)?.[1];
      return {
        name: [cluster, name].filter(Boolean).join('-'),
        spec: { engine: 'kafka', partitions: data.partitionCount },
      };
    },
  },
  'bigquery.googleapis.com/Dataset': {
    type: 'warehouse',
    map: (data, asset, { ids }) => {
      const name = lastSegment(asset.name);
      if (name.startsWith('_')) return undefined; // hidden, for query results
      return {
        name,
        spec: { engine: 'bigquery' },
        references: refs({
          encryptionKey: ids.key(
            data.defaultEncryptionConfiguration?.kmsKeyName,
          ),
        }),
        tags: data.labels,
      };
    },
  },
  'file.googleapis.com/Instance': {
    type: 'filesystem',
    map: (data, asset, { ids }) => {
      const network: string | undefined = data.networks?.[0]?.network;
      return {
        name: lastSegment(asset.name),
        spec: { protocol: 'nfs' },
        references: refs({
          encryptionKey: ids.key(data.kmsKeyName),
          network:
            ids.compute(network) ??
            // Usually only a name, of a network in the same project.
            (network
              ? ids.compute(
                  `projects/${ids.projectOf(
                    asset.name,
                  )}/global/networks/${network}`,
                )
              : undefined),
        }),
        tags: data.labels,
      };
    },
  },
  'compute.googleapis.com/Instance': {
    type: 'vm',
    map: (data, _asset, { ids }) => {
      // GKE replaces its nodes all the time. The cluster stands for them.
      if (data.labels && 'goog-gke-node' in data.labels) return undefined;
      const nic = data.networkInterfaces?.[0];
      return {
        name: data.name,
        spec: {
          machineType: data.machineType && lastSegment(data.machineType),
          zone: data.zone && lastSegment(data.zone),
        },
        references: refs({
          network: ids.compute(nic?.network),
          subnet: ids.compute(nic?.subnetwork),
        }),
        tags: data.labels,
      };
    },
  },
  'iam.googleapis.com/ServiceAccount': {
    type: 'identity',
    map: data =>
      data.email && {
        externalId: data.email,
        name: data.email.split('@')[0],
        spec: { principal: data.email, principalType: 'service-account' },
      },
  },
};

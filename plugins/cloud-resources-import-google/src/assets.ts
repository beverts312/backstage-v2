import {
  DiscoveredReferences,
  DiscoveredResource,
  ExternalRef,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { Asset } from './client';
import { ResourceIds, lastSegment, regionOf } from './names';

/** What an asset turns into. The provider adds the rest. */
export type MappedAsset = Pick<DiscoveredResource, 'name'> &
  Partial<
    Pick<
      DiscoveredResource,
      'externalId' | 'region' | 'spec' | 'references' | 'tags'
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
}

type Mapper = (
  data: Record<string, any>,
  asset: Asset,
  index: ScopeIndex,
) => MappedAsset | undefined;

interface AssetMapping {
  type: DiscoveredResource['type'];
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

/** Without its tag or digest, which change on every deploy. */
export const imageRepository = (image?: string) =>
  image?.replace(/@.*$/, '').replace(/:[^/:]*$/, '') || undefined;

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

const forwardingRule: Mapper = (data, _asset, { ids }) => {
  const target: string = data.target ?? '';
  // These share the API but don't balance load: Private Service Connect
  // endpoints, Classic VPN and forwarding to a single instance.
  const usesPsc =
    target.includes('/serviceAttachments/') ||
    ['all-apis', 'vpc-sc'].includes(target);
  if (usesPsc || /\/target(VpnGateways|Instances)\//.test(target)) {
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
    map: forwardingRule,
  },
  'compute.googleapis.com/GlobalForwardingRule': {
    type: 'load-balancer',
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

import { CloudResourceType } from './types';

/**
 * How a vendor is shown and linked to in the UI.
 *
 * @public
 */
export interface VendorDefinition {
  /** The `spec.vendor` value. */
  id: string;
  displayName: string;
  /**
   * Identifier of the vendor's icon. The frontend maps it to a component, so
   * this package stays free of React.
   */
  icon: string;
  /** Vendor-specific names for resource types, e.g. `account` → "AWS account". */
  terms: Partial<Record<CloudResourceType, string>>;
  /**
   * The name for one resource, when its id says more than its type, e.g. "ECS
   * cluster". `terms` has the name for the rest.
   */
  termFor?(externalId: string, type: CloudResourceType): string | undefined;
  /** A link to the resource in the vendor's console, when one can be built. */
  consoleUrl(externalId: string, type: CloudResourceType): string | undefined;
}

const AWS_ARN = /^arn:[^:]*:([^:]*):([^:]*):[^:]*:(.+)$/;

const aws: VendorDefinition = {
  id: 'aws',
  displayName: 'AWS',
  icon: 'aws',
  terms: {
    account: 'AWS account',
    network: 'VPC',
    bucket: 'S3 bucket',
    database: 'RDS database',
    cache: 'ElastiCache cluster',
    queue: 'SQS queue',
    topic: 'SNS topic',
    cluster: 'EKS cluster',
    function: 'Lambda function',
    registry: 'ECR repository',
    vm: 'EC2 instance',
    'dns-zone': 'Route 53 hosted zone',
    'dns-record': 'Route 53 record',
    certificate: 'ACM certificate',
    cdn: 'CloudFront distribution',
    'load-balancer': 'Elastic Load Balancer',
    secret: 'Secrets Manager secret',
    key: 'KMS key',
    identity: 'IAM role',
    gateway: 'VPC gateway',
    firewall: 'Security group',
    'private-endpoint': 'VPC endpoint',
    'api-gateway': 'API Gateway API',
    stream: 'Kinesis data stream',
    'container-service': 'ECS service',
    warehouse: 'Redshift cluster',
    filesystem: 'EFS file system',
  },
  termFor(externalId, type) {
    const service = AWS_ARN.exec(externalId)?.[1];
    return type === 'cluster' && service === 'ecs' ? 'ECS cluster' : undefined;
  },
  consoleUrl(externalId, type) {
    const match = AWS_ARN.exec(externalId);
    if (!match) {
      return undefined;
    }
    const [, service, region, resource] = match;
    if (type === 'bucket' && service === 's3') {
      return `https://s3.console.aws.amazon.com/s3/buckets/${resource}`;
    }
    if (type === 'dns-record') {
      // Records have no ARN of their own, so link to their zone's records.
      const zone = /^hostedzone\/([^/]+)/.exec(resource)?.[1];
      return (
        zone &&
        `https://console.aws.amazon.com/route53/v2/hostedzones#ListRecordSets/${zone}`
      );
    }
    const query = new URLSearchParams({ arn: externalId });
    return `https://${
      region ? `${region}.` : ''
    }console.aws.amazon.com/go/view?${query}`;
  },
};

const google: VendorDefinition = {
  id: 'google',
  displayName: 'Google Cloud',
  icon: 'google',
  terms: {
    account: 'Google project',
    network: 'VPC network',
    subnet: 'Subnetwork',
    bucket: 'Cloud Storage bucket',
    database: 'Cloud SQL instance',
    cache: 'Memorystore instance',
    topic: 'Pub/Sub topic',
    cluster: 'GKE cluster',
    function: 'Cloud Run function',
    registry: 'Artifact Registry repository',
    vm: 'Compute Engine instance',
    'dns-zone': 'Cloud DNS zone',
    'dns-record': 'Cloud DNS record set',
    certificate: 'Managed certificate',
    'load-balancer': 'Cloud Load Balancer',
    secret: 'Secret Manager secret',
    key: 'Cloud KMS key',
    identity: 'Service account',
    gateway: 'Cloud NAT or VPN gateway',
    firewall: 'VPC firewall rule',
    'private-endpoint': 'Private Service Connect endpoint',
    'api-gateway': 'API Gateway',
    stream: 'Managed Kafka topic',
    'container-service': 'Cloud Run service',
    warehouse: 'BigQuery dataset',
    filesystem: 'Filestore instance',
  },
  consoleUrl(externalId, type) {
    if (type === 'account') {
      const [, kind, id] =
        /^(folder|organization)s\/(\d+)$/.exec(externalId) ?? [];
      if (kind) {
        return `https://console.cloud.google.com/welcome?${
          kind === 'folder' ? 'folder' : 'organizationId'
        }=${id}`;
      }
      return `https://console.cloud.google.com/home/dashboard?project=${encodeURIComponent(
        externalId,
      )}`;
    }
    if (type === 'bucket') {
      return `https://console.cloud.google.com/storage/browser/${encodeURIComponent(
        externalId,
      )}`;
    }
    return undefined;
  },
};

const azure: VendorDefinition = {
  id: 'azure',
  displayName: 'Azure',
  icon: 'azure',
  terms: {
    account: 'Azure subscription',
    network: 'Virtual network',
    bucket: 'Blob container',
    database: 'Azure SQL database',
    cache: 'Azure Cache for Redis',
    queue: 'Service Bus queue',
    cluster: 'AKS cluster',
    function: 'Azure Function',
    registry: 'Container registry',
    vm: 'Virtual machine',
    'dns-zone': 'DNS zone',
    'dns-record': 'DNS record set',
    certificate: 'Certificate',
    cdn: 'Front Door profile',
    'load-balancer': 'Load balancer',
    secret: 'Key Vault secret',
    key: 'Key Vault key',
    identity: 'Managed identity',
    gateway: 'NAT or VPN gateway',
    firewall: 'Network security group',
    'private-endpoint': 'Private endpoint',
    'api-gateway': 'API Management service',
    stream: 'Event Hub',
    'container-service': 'Container App',
    warehouse: 'Synapse workspace',
    filesystem: 'Azure file share',
  },
  consoleUrl(externalId) {
    return externalId.startsWith('/subscriptions/')
      ? `https://portal.azure.com/#@/resource${externalId}`
      : undefined;
  },
};

const cloudflare: VendorDefinition = {
  id: 'cloudflare',
  displayName: 'Cloudflare',
  icon: 'cloudflare',
  terms: {
    account: 'Cloudflare account',
    bucket: 'R2 bucket',
    database: 'D1 database',
    queue: 'Queue',
    function: 'Worker',
    'dns-zone': 'Zone',
    'dns-record': 'DNS record',
    cdn: 'Zone',
    firewall: 'WAF ruleset',
    'container-service': 'Container',
  },
  consoleUrl(externalId, type) {
    return type === 'account'
      ? `https://dash.cloudflare.com/${encodeURIComponent(externalId)}`
      : undefined;
  },
};

const github: VendorDefinition = {
  id: 'github',
  displayName: 'GitHub',
  icon: 'github',
  terms: {
    account: 'GitHub organization',
    registry: 'Container registry',
  },
  consoleUrl(externalId, type) {
    return type === 'account'
      ? `https://github.com/${encodeURIComponent(externalId)}`
      : undefined;
  },
};

/**
 * The vendors with their own icons, terminology and console links.
 *
 * @public
 */
export const CLOUD_VENDORS: Readonly<Record<string, VendorDefinition>> =
  Object.freeze(
    Object.fromEntries(
      [aws, google, azure, cloudflare, github].map(vendor => [
        vendor.id,
        vendor,
      ]),
    ),
  );

/**
 * Look up a vendor by its `spec.vendor` value. Unknown vendors are allowed, so
 * this falls back to a generic definition with no terms or console links.
 *
 * @public
 */
export function getVendor(id: string): VendorDefinition {
  return (
    CLOUD_VENDORS[id.toLowerCase()] ?? {
      id,
      displayName: id,
      icon: 'cloud',
      terms: {},
      consoleUrl: () => undefined,
    }
  );
}

/**
 * The vendor's name for a resource type, e.g. "Google project" for an
 * `account` on `google`. Falls back to the plain type name. Give the
 * resource's `externalId` too, if it has one, to tell apart what a vendor has
 * several of, such as ECS and EKS clusters.
 *
 * @public
 */
export function getResourceTerm(
  vendor: string | undefined,
  type: CloudResourceType,
  externalId?: string,
): string {
  if (!vendor) {
    return type;
  }
  const { terms, termFor } = getVendor(vendor);
  return (externalId && termFor?.(externalId, type)) || terms[type] || type;
}

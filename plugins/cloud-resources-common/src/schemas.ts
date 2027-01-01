import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import { CloudResourceType } from './types';

/**
 * A reference to a catalog entity, normalised to `kind:namespace/name` in
 * lower case. The kind defaults to `resource` and the namespace to `default`.
 *
 * @public
 */
export const entityRefSchema = z.string().transform((value, ctx) => {
  try {
    return stringifyEntityRef(
      parseEntityRef(value, { defaultKind: 'resource' }),
    );
  } catch (error) {
    ctx.addIssue({
      code: 'custom',
      message: `Invalid entity reference: ${(error as Error).message}`,
    });
    return z.NEVER;
  }
});

const text = z.string().trim().min(1);
const count = z.number().int().nonnegative();
const mountPath = text.refine(
  path =>
    path.startsWith('/') &&
    path
      .slice(1)
      .split('/')
      .every(part => !['', '.', '..'].includes(part)),
  "Must be an absolute path other than /, with no empty, '.' or '..' part",
);
const refs = z.array(entityRefSchema);

const commonShape = {
  vendor: text.optional(),
  account: entityRefSchema.optional(),
  region: text.optional(),
  externalId: text.optional(),
  environment: text.optional(),
  network: entityRefSchema.optional(),
};

// Loose so that `owner`, `lifecycle` and other spec keys pass through.
const resource = <T extends z.core.$ZodLooseShape>(shape: T) =>
  z.looseObject({ ...commonShape, ...shape });

const firewallRuleSchema = z.object({
  direction: z.enum(['ingress', 'egress']).optional(),
  action: z.enum(['allow', 'deny']).optional(),
  protocol: text.optional(),
  ports: text.optional(),
  cidrBlocks: z.array(text).optional(),
  description: text.optional(),
});

const rotationSchema = z.object({
  enabled: z.boolean().optional(),
  interval: text.optional(),
});

const days = z.number().int().positive();

// Strict, and never without a condition on age or versions: with a misspelt
// condition dropped, a delete rule would apply to every object.
const lifecycleRuleSchema = z
  .strictObject({
    action: z.enum(['delete', 'set-storage-class', 'abort-multipart-upload']),
    storageClass: text.optional(),
    ageDays: days.optional(),
    noncurrentDays: days.optional(),
    newerVersions: z.number().int().positive().optional(),
    prefixes: z.array(text).min(1).optional(),
  })
  .superRefine((rule, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: 'custom', message });
    if (rule.action === 'abort-multipart-upload') {
      if (rule.ageDays === undefined) {
        issue('abort-multipart-upload needs ageDays');
      }
      if (
        rule.noncurrentDays !== undefined ||
        rule.newerVersions !== undefined
      ) {
        issue('abort-multipart-upload only takes ageDays and prefixes');
      }
    } else if (
      rule.ageDays === undefined &&
      rule.noncurrentDays === undefined &&
      rule.newerVersions === undefined
    ) {
      issue('A rule needs ageDays, noncurrentDays or newerVersions');
    }
    if ((rule.action === 'set-storage-class') !== !!rule.storageClass) {
      issue('storageClass is required for set-storage-class, and only for it');
    }
  });

const corsRuleSchema = z.object({
  origins: z.array(text).min(1),
  methods: z.array(text).min(1),
  responseHeaders: z.array(text).optional(),
  maxAgeSeconds: count.optional(),
});

// Strict, and no wildcards: an entry that says something else than was meant could
// let in more. Not trimmed, as Terraform reads the same file.
const trustSchema = z
  .strictObject({
    github: z
      .string()
      .regex(/^[\w-]+\/[\w.-]+$/, 'Must be a repo, as owner/name')
      .optional(),
    branch: z
      .string()
      .regex(
        /^(?!refs\/)[^\s*?[\\~^:]+$/,
        'Must be the name of one branch, without refs/heads/ or wildcards',
      )
      .optional(),
    anyBranch: z.literal(true, 'Must be true, or left out').optional(),
    identity: entityRefSchema.optional(),
    service: z
      .string()
      .regex(
        /^[a-z0-9-]+(\.[a-z0-9-]+)*\.amazonaws\.com(\.cn)?$/,
        'Must be an AWS service, such as lambda.amazonaws.com',
      )
      .optional(),
  })
  .superRefine((entry, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: 'custom', message });
    const kinds = [entry.github, entry.identity, entry.service];
    if (kinds.filter(kind => kind !== undefined).length !== 1) {
      issue('Needs exactly one of github, identity and service');
      return;
    }
    const branches = [entry.branch, entry.anyBranch];
    const set = branches.filter(value => value !== undefined).length;
    if (entry.github !== undefined && set !== 1) {
      issue('github needs either branch, or anyBranch: true');
    }
    if (entry.github === undefined && set > 0) {
      issue('branch and anyBranch are only for github');
    }
  });

const accessSchema = z.strictObject({
  resource: entityRefSchema,
  level: z.enum(['read', 'write', 'admin']),
});

/**
 * The fields of every cloud resource type. All are optional.
 *
 * @public
 */
export const commonFieldsSchema = resource({});

/**
 * Field schema for each cloud resource type. Every field is optional.
 *
 * @public
 */
export const cloudResourceSchemas = {
  account: resource({
    accountId: text.optional(),
    parent: entityRefSchema.optional(),
  }),
  network: resource({
    cidrBlocks: z.array(text).optional(),
    peers: refs.optional(),
  }),
  subnet: resource({
    cidrBlock: text.optional(),
    zone: text.optional(),
    visibility: z.enum(['public', 'private']).optional(),
  }),
  bucket: resource({
    versioning: z.boolean().optional(),
    publicAccess: z.boolean().optional(),
    encryptionKey: entityRefSchema.optional(),
    storageClass: text.optional(),
    labels: z.record(z.string(), z.string()).optional(),
    lifecycleRules: z.array(lifecycleRuleSchema).optional(),
    cors: z.array(corsRuleSchema).optional(),
  }),
  database: resource({
    engine: text.optional(),
    engineVersion: text.optional(),
    tier: text.optional(),
    highAvailability: z.boolean().optional(),
    endpoint: text.optional(),
    subnets: refs.optional(),
  }),
  cache: resource({
    engine: z.enum(['redis', 'valkey', 'memcached']).optional(),
    engineVersion: text.optional(),
    tier: text.optional(),
    endpoint: text.optional(),
    subnets: refs.optional(),
  }),
  queue: resource({
    fifo: z.boolean().optional(),
    deadLetterQueue: entityRefSchema.optional(),
    url: text.optional(),
  }),
  topic: resource({
    subscribers: refs.optional(),
  }),
  cluster: resource({
    kubernetesVersion: text.optional(),
    endpoint: text.optional(),
    kubernetesClusterName: text.optional(),
    subnets: refs.optional(),
  }),
  function: resource({
    runtime: text.optional(),
    triggers: refs.optional(),
    identity: entityRefSchema.optional(),
    subnets: refs.optional(),
  }),
  registry: resource({
    format: text.optional(),
    url: text.optional(),
    visibility: z.enum(['public', 'private']).optional(),
  }),
  vm: resource({
    machineType: text.optional(),
    image: text.optional(),
    zone: text.optional(),
    subnet: entityRefSchema.optional(),
  }),
  'dns-zone': resource({
    domain: text.optional(),
    visibility: z.enum(['public', 'private']).optional(),
    nameservers: z.array(text).optional(),
  }),
  // One record set: every value a name has for one record type.
  'dns-record': resource({
    dnsZone: entityRefSchema.optional(),
    domain: text.optional(),
    recordType: text.optional(),
    values: z.array(text).optional(),
    ttl: count.optional(),
    proxied: z.boolean().optional(),
    routingPolicy: text.optional(),
    targets: refs.optional(),
  }),
  certificate: resource({
    domains: z.array(text).optional(),
    issuer: text.optional(),
    expiresAt: text.optional(),
    autoRenew: z.boolean().optional(),
  }),
  cdn: resource({
    domains: z.array(text).optional(),
    origins: refs.optional(),
  }),
  'load-balancer': resource({
    scheme: z.enum(['external', 'internal']).optional(),
    layer: z.enum(['l4', 'l7']).optional(),
    dnsName: text.optional(),
    targets: refs.optional(),
    subnets: refs.optional(),
  }),
  secret: resource({
    rotation: rotationSchema.optional(),
    encryptionKey: entityRefSchema.optional(),
  }),
  key: resource({
    purpose: z.enum(['encrypt', 'sign', 'mac']).optional(),
    protection: z.enum(['software', 'hsm']).optional(),
    rotation: rotationSchema.optional(),
  }),
  identity: resource({
    principal: text.optional(),
    principalType: z
      .enum(['role', 'service-account', 'managed-identity'])
      .optional(),
    trustedBy: z.array(trustSchema).optional(),
    access: z.array(accessSchema).optional(),
  }).superRefine((spec, ctx) => {
    spec.trustedBy?.forEach((entry, index) => {
      if (entry.service !== undefined && spec.vendor?.toLowerCase() !== 'aws') {
        ctx.addIssue({
          code: 'custom',
          path: ['trustedBy', index, 'service'],
          message: 'Only for identities with vendor aws',
        });
      }
    });
    const seen = new Set<string>();
    spec.access?.forEach(({ resource: ref }, index) => {
      if (seen.has(ref)) {
        ctx.addIssue({
          code: 'custom',
          path: ['access', index, 'resource'],
          message: `${ref} is listed twice`,
        });
      }
      seen.add(ref);
    });
    // Only with the fields above, which say what the identity should be. Without
    // them, an entity describes what there is, and was valid before.
    if (
      (spec.trustedBy || spec.access) &&
      spec.principal !== undefined &&
      spec.externalId !== undefined &&
      spec.principal !== spec.externalId
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['principal'],
        message: 'Must be the same as externalId, or left out',
      });
    }
  }),
  gateway: resource({
    gatewayType: z.enum(['internet', 'nat', 'vpn', 'transit']).optional(),
    networks: refs.optional(),
    subnet: entityRefSchema.optional(),
    publicIps: z.array(text).optional(),
  }),
  firewall: resource({
    rules: z.array(firewallRuleSchema).optional(),
    appliesTo: refs.optional(),
  }),
  'private-endpoint': resource({
    service: entityRefSchema.optional(),
    subnet: entityRefSchema.optional(),
    dnsName: text.optional(),
  }),
  'api-gateway': resource({
    protocol: text.optional(),
    endpoint: text.optional(),
    domains: z.array(text).optional(),
    backends: refs.optional(),
  }),
  stream: resource({
    engine: text.optional(),
    partitions: count.optional(),
    retention: text.optional(),
    consumers: refs.optional(),
    encryptionKey: entityRefSchema.optional(),
  }),
  'container-service': resource({
    image: text.optional(),
    desiredCount: count.optional(),
    cluster: entityRefSchema.optional(),
    subnets: refs.optional(),
    identity: entityRefSchema.optional(),
  }),
  warehouse: resource({
    engine: text.optional(),
    endpoint: text.optional(),
    encryptionKey: entityRefSchema.optional(),
    subnets: refs.optional(),
  }),
  filesystem: resource({
    protocol: z.enum(['nfs', 'smb']).optional(),
    throughput: text.optional(),
    server: entityRefSchema.optional(),
    mounts: z
      .array(z.object({ by: entityRefSchema, path: mountPath }))
      .optional(),
    encryptionKey: entityRefSchema.optional(),
    subnets: refs.optional(),
  }),
} satisfies Record<CloudResourceType, z.ZodType>;

/**
 * The parsed spec of a cloud resource of the given type.
 *
 * @public
 */
export type CloudResourceSpec<T extends CloudResourceType = CloudResourceType> =
  {
    [K in T]: z.output<(typeof cloudResourceSchemas)[K]> & { type: K };
  }[T];

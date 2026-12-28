import {
  CloudProvider,
  DiscoveredResource,
  DiscoveryScope,
  ResourceMapping,
  SourceConfig,
  normalizeFirewallRules,
  slugify,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { z } from 'zod';
import { CloudflareClient } from './client';

const VENDOR = 'cloudflare';

/**
 * The types the Cloudflare provider imports, and the fields it owns.
 *
 * @public
 */
export const CLOUDFLARE_MAPPINGS: ResourceMapping[] = [
  { vendor: VENDOR, type: 'account', managedFields: ['accountId'] },
  {
    vendor: VENDOR,
    type: 'dns-zone',
    managedFields: ['domain', 'visibility', 'nameservers'],
  },
  {
    vendor: VENDOR,
    type: 'dns-record',
    managedFields: [
      'dnsZone',
      'domain',
      'recordType',
      'values',
      'ttl',
      'proxied',
      'targets',
    ],
    optIn: true,
  },
  { vendor: VENDOR, type: 'bucket', managedFields: [] },
  { vendor: VENDOR, type: 'database', managedFields: ['engine'] },
  { vendor: VENDOR, type: 'queue', managedFields: ['deadLetterQueue'] },
  { vendor: VENDOR, type: 'function', managedFields: ['triggers'] },
  {
    vendor: VENDOR,
    type: 'firewall',
    managedFields: ['rules', 'appliesTo'],
  },
];

const accountSchema = z.union([
  z.string().trim().min(1),
  z.object({
    id: z.string().trim().min(1),
    /** Prefixes the account's resource names. Defaults to its name. */
    alias: z.string().trim().min(1).optional(),
  }),
]);

/**
 * The options of a Cloudflare source.
 *
 * ```yaml
 * - vendor: cloudflare
 *   accounts:               # default: every account the token can see
 *     - 0123456789abcdef
 *     - { id: fedcba9876543210, alias: marketing }
 * ```
 *
 * @public
 */
export const cloudflareSourceSchema = z.looseObject({
  vendor: z.literal(VENDOR),
  accounts: z.array(accountSchema).min(1).optional(),
});

/**
 * Options for {@link createCloudflareProvider}.
 *
 * @public
 */
export interface CloudflareProviderOptions {
  /**
   * A read-only API token. Defaults to the `CLOUDFLARE_API_TOKEN`
   * environment variable when a run starts. It needs Account Settings Read,
   * Zone Read, Workers R2 Storage Read, D1 Read, Queues Read, Workers
   * Scripts Read, Zone WAF Read and DNS Read, for the types you import.
   */
  apiToken?: string;
  /** For tests and proxies. */
  fetch?: typeof fetch;
  baseUrl?: string;
  /** Waits between retries. Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
}

interface CloudflareAccount {
  id: string;
  name: string;
}

interface Zone {
  id: string;
  name: string;
  name_servers?: string[];
}

interface DnsRecord {
  name: string;
  type: string;
  content?: string;
  /** 1 means automatic. */
  ttl?: number;
  proxied?: boolean;
  priority?: number;
  data?: {
    priority?: number;
    weight?: number;
    port?: number;
    target?: string;
  };
  /** Each is `name:value`, or only a name. */
  tags?: string[];
}

/** The part of the WAF where a zone's own rules are. */
const WAF_CUSTOM_PHASE = 'http_request_firewall_custom';

interface Ruleset {
  id: string;
  kind?: string;
  phase?: string;
  rules?: {
    action?: string;
    description?: string;
    expression?: string;
    enabled?: boolean;
  }[];
}

interface R2Bucket {
  name: string;
  location?: string;
}

interface D1Database {
  uuid: string;
  name: string;
}

interface QueueConsumer {
  script?: string;
  script_name?: string;
  service?: string;
  type?: string;
  dead_letter_queue?: string;
  settings?: { dead_letter_queue?: string };
}

interface Queue {
  queue_id: string;
  queue_name: string;
  consumers?: QueueConsumer[];
}

interface WorkerScript {
  id: string;
}

function parseSource(source: SourceConfig) {
  const result = cloudflareSourceSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid cloudflare source: ${result.error.issues
        .map(i => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ')}`,
    );
  }
  return result.data;
}

const accountRef = (id: string) => ({ externalId: id });

/**
 * The `externalId` of an R2 bucket, which Cloudflare names but gives no id.
 *
 * @public
 */
export const r2BucketId = (accountId: string, name: string) =>
  `${accountId}/r2/${name}`;

/**
 * The `externalId` of a Worker, which Cloudflare names but gives no id.
 *
 * @public
 */
export const workerId = (accountId: string, name: string) =>
  `${accountId}/workers/${name}`;

/**
 * The `externalId` of a DNS record. Cloudflare has a record for each value,
 * with an id that changes when it is made again, so this names the whole set.
 *
 * @public
 */
export const dnsRecordId = (zoneId: string, name: string, type: string) =>
  `${zoneId}/dns/${name}/${type}`;

/** What a rule does, for the actions that let requests in or keep them out. */
const WAF_ACTIONS: Record<string, 'allow' | 'deny'> = {
  block: 'deny',
  skip: 'allow',
};

/** The model has no field for a rule's expression, so it is described. */
function wafRules(ruleset: Ruleset) {
  return normalizeFirewallRules(
    (ruleset.rules ?? [])
      .filter(rule => rule.enabled !== false)
      .map(({ action = '', description, expression }) => ({
        direction: 'ingress',
        action: WAF_ACTIONS[action],
        description: [
          description,
          `${action}${expression ? ` if ${expression}` : ''}`,
        ]
          .filter(Boolean)
          .join(': '),
      })),
  );
}

/** A record's value as in a zone file, with the priority Cloudflare splits off. */
function recordValue({ type, content = '', priority, data }: DnsRecord) {
  if (type === 'MX' && priority !== undefined) return `${priority} ${content}`;
  if (type === 'SRV' && data?.target) {
    return [data.priority ?? priority, data.weight, data.port, data.target]
      .filter(part => part !== undefined)
      .join(' ');
  }
  return content;
}

/** A zone's records, with the values of each name and type together. */
function recordSets(zone: Zone, records: DnsRecord[]) {
  const sets = new Map<string, DnsRecord[]>();
  for (const record of records) {
    const id = dnsRecordId(zone.id, record.name, record.type);
    sets.set(id, [...(sets.get(id) ?? []), record]);
  }
  return [...sets].map(([externalId, set]) => {
    const { name, type, ttl } = set[0];
    const values = set.map(recordValue).filter(Boolean).sort();
    const tags = set
      .flatMap(record => record.tags ?? [])
      .map(tag => {
        const [key, ...value] = tag.split(':');
        return [key, value.join(':')];
      });
    return {
      type: 'dns-record' as const,
      externalId,
      name: `${name} ${type}`,
      spec: {
        domain: name,
        recordType: type,
        ...(values.length ? { values } : {}),
        ...(ttl && ttl !== 1 ? { ttl } : {}),
        // Only these can be proxied.
        ...(['A', 'AAAA', 'CNAME'].includes(type)
          ? { proxied: set.some(record => record.proxied) }
          : {}),
      },
      references: { dnsZone: { externalId: zone.id } },
      ...(tags.length ? { tags: Object.fromEntries(tags) } : {}),
    };
  });
}

/**
 * Discovers Cloudflare accounts, zones, DNS records, R2 buckets, D1 databases, Queues,
 * Workers and WAF custom rules. Each account is one scope. Workers get `triggers[]` from the
 * queues they consume, and queues get their `deadLetterQueue`.
 *
 * @public
 */
export function createCloudflareProvider(
  options: CloudflareProviderOptions = {},
): CloudProvider {
  const client = (signal?: AbortSignal) => {
    const apiToken = options.apiToken ?? process.env.CLOUDFLARE_API_TOKEN;
    if (!apiToken) {
      throw new Error(
        'No Cloudflare API token. Set CLOUDFLARE_API_TOKEN to a read-only token.',
      );
    }
    return new CloudflareClient({
      apiToken,
      fetch: options.fetch,
      baseUrl: options.baseUrl,
      sleep: options.sleep,
      signal,
    });
  };

  const aliases = new Map<string, string>();

  return {
    vendor: VENDOR,
    mappings: CLOUDFLARE_MAPPINGS,

    async scopes(source, ctx): Promise<DiscoveryScope[]> {
      const parsed = parseSource(source);
      if (parsed.accounts) {
        return parsed.accounts.map(account => {
          const id = typeof account === 'string' ? account : account.id;
          if (typeof account !== 'string' && account.alias) {
            aliases.set(id, account.alias);
          }
          return { id, description: `Cloudflare account ${id}` };
        });
      }
      const accounts = await client(ctx.signal).list<CloudflareAccount>(
        '/accounts',
      );
      return accounts.map(account => ({
        id: account.id,
        description: `Cloudflare account ${account.name} (${account.id})`,
      }));
    },

    async *discover(_source, scope, ctx): AsyncGenerator<DiscoveredResource> {
      const api = client(ctx.signal);
      const types = new Set<string>(ctx.types);
      const accountId = scope.id;
      const { result: account } = await api.get<CloudflareAccount>(
        `/accounts/${encodeURIComponent(accountId)}`,
      );
      const alias =
        slugify(aliases.get(accountId) ?? account.name) || accountId;
      const base = {
        vendor: VENDOR,
        accountAlias: alias,
        account: accountRef(accountId),
      };
      const accountPath = `/accounts/${encodeURIComponent(accountId)}`;

      if (types.has('account')) {
        yield {
          vendor: VENDOR,
          type: 'account',
          externalId: accountId,
          name: aliases.get(accountId) ?? account.name,
          spec: { accountId },
        } satisfies DiscoveredResource;
      }

      const needZones = ['dns-zone', 'dns-record', 'firewall'].some(type =>
        types.has(type),
      );
      const zones = needZones
        ? await api.list<Zone>('/zones', {
            query: { 'account.id': accountId },
          })
        : [];
      if (types.has('dns-zone')) {
        for (const zone of zones) {
          yield {
            ...base,
            type: 'dns-zone',
            externalId: zone.id,
            name: zone.name,
            spec: {
              domain: zone.name,
              visibility: 'public',
              ...(zone.name_servers?.length
                ? { nameservers: [...zone.name_servers].sort() }
                : {}),
            },
          } satisfies DiscoveredResource;
        }
      }

      if (types.has('dns-record')) {
        for (const zone of zones) {
          const records = await api.list<DnsRecord>(
            `/zones/${encodeURIComponent(zone.id)}/dns_records`,
          );
          for (const set of recordSets(zone, records)) {
            yield { ...base, ...set } satisfies DiscoveredResource;
          }
        }
      }

      if (types.has('firewall')) {
        for (const zone of zones) {
          const path = `/zones/${encodeURIComponent(zone.id)}/rulesets`;
          const rulesets = await api.list<Ruleset>(path);
          for (const { id, kind, phase } of rulesets) {
            if (kind !== 'zone' || phase !== WAF_CUSTOM_PHASE) continue;
            // The list leaves out the rules.
            const { result: ruleset } = await api.get<Ruleset>(
              `${path}/${encodeURIComponent(id)}`,
            );
            const rules = wafRules(ruleset);
            yield {
              ...base,
              type: 'firewall',
              externalId: id,
              name: `${zone.name} waf`,
              ...(rules ? { spec: { rules } } : {}),
              references: { appliesTo: [{ externalId: zone.id }] },
            } satisfies DiscoveredResource;
          }
        }
      }

      if (types.has('bucket')) {
        const buckets = await api.list<R2Bucket>(`${accountPath}/r2/buckets`, {
          pick: result => result?.buckets ?? [],
        });
        for (const bucket of buckets) {
          yield {
            ...base,
            type: 'bucket',
            externalId: r2BucketId(accountId, bucket.name),
            name: bucket.name,
            ...(bucket.location
              ? { region: bucket.location.toLowerCase() }
              : {}),
          } satisfies DiscoveredResource;
        }
      }

      if (types.has('database')) {
        const databases = await api.list<D1Database>(
          `${accountPath}/d1/database`,
        );
        for (const database of databases) {
          yield {
            ...base,
            type: 'database',
            externalId: database.uuid,
            name: database.name,
            spec: { engine: 'sqlite' },
          } satisfies DiscoveredResource;
        }
      }

      // Queues are needed for Workers' triggers even when not imported.
      const needQueues = types.has('queue') || types.has('function');
      const queues = needQueues
        ? await api.list<Queue>(`${accountPath}/queues`)
        : [];
      const queueIdByName = new Map(
        queues.map(q => [q.queue_name, q.queue_id]),
      );
      const consumedBy = new Map<string, Set<string>>(); // script → queue ids
      for (const queue of queues) {
        for (const consumer of queue.consumers ?? []) {
          const script =
            consumer.script_name ?? consumer.script ?? consumer.service;
          if (!script || (consumer.type && consumer.type !== 'worker')) {
            continue;
          }
          const set = consumedBy.get(script) ?? new Set<string>();
          set.add(queue.queue_id);
          consumedBy.set(script, set);
        }
      }

      if (types.has('queue')) {
        for (const queue of queues) {
          const dlqName = queue.consumers
            ?.map(c => c.dead_letter_queue ?? c.settings?.dead_letter_queue)
            .find(Boolean);
          const dlqId = dlqName ? queueIdByName.get(dlqName) : undefined;
          if (dlqName && !dlqId) {
            ctx.logger.warn(
              `Queue ${queue.queue_name} has dead letter queue ${dlqName}, which isn't in account ${accountId}.`,
            );
          }
          yield {
            ...base,
            type: 'queue',
            externalId: queue.queue_id,
            name: queue.queue_name,
            ...(dlqId
              ? { references: { deadLetterQueue: { externalId: dlqId } } }
              : {}),
          } satisfies DiscoveredResource;
        }
      }

      if (types.has('function')) {
        const scripts = await api.list<WorkerScript>(
          `${accountPath}/workers/scripts`,
        );
        for (const script of scripts) {
          const triggers = [...(consumedBy.get(script.id) ?? [])];
          yield {
            ...base,
            type: 'function',
            externalId: workerId(accountId, script.id),
            name: script.id,
            ...(triggers.length
              ? {
                  references: {
                    triggers: triggers.sort().map(id => ({ externalId: id })),
                  },
                }
              : {}),
          } satisfies DiscoveredResource;
        }
      }
    },
  };
}

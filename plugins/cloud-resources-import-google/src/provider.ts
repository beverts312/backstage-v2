import {
  CloudProvider,
  DiscoveredResource,
  DiscoveryScope,
  ExternalRef,
  SourceConfig,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { GoogleAuth } from 'google-auth-library';
import { z } from 'zod';
import { APIGEE, ASSET_MAPPINGS, Machine, ScopeIndex } from './assets';
import { Asset, GoogleAuthHeaders, GoogleClient } from './client';
import { GOOGLE_MAPPINGS } from './mappings';
import { ResourceIds, lastSegment, regionOf } from './names';

const VENDOR = 'google';

const PROJECT = 'cloudresourcemanager.googleapis.com/Project';
const FOLDER = 'cloudresourcemanager.googleapis.com/Folder';
const ORGANIZATION = 'cloudresourcemanager.googleapis.com/Organization';
const SUBSCRIPTION = 'pubsub.googleapis.com/Subscription';
const FUNCTION = 'cloudfunctions.googleapis.com/Function';
const RUN_SERVICE = 'run.googleapis.com/Service';
const ADDRESS = 'compute.googleapis.com/Address';
const SERVICE_ATTACHMENT = 'compute.googleapis.com/ServiceAttachment';
const INSTANCE = 'compute.googleapis.com/Instance';
const CLUSTER = 'container.googleapis.com/Cluster';

/**
 * Types that Cloud Asset Inventory may not have everywhere yet. Asking for one
 * it doesn't know fails the whole scan, so these are asked for in a way that
 * leaves out the unknown ones.
 */
const MAYBE_UNKNOWN =
  /^(apigateway|apigee|managedkafka)\.|\/(Router|VpnGateway|TargetVpnGateway|Firewall|\w*FirewallPolicy|ServiceAttachment|Address)$|^(bigquery|file)\./;

const scopeSchema = z
  .string()
  .trim()
  .regex(
    /^((organizations|folders)\/\d+|projects\/[a-z0-9][a-z0-9.:-]*)$/,
    'must be organizations/<number>, folders/<number> or projects/<id>',
  );

/**
 * The options of a Google source.
 *
 * ```yaml
 * - vendor: google
 *   scopes:                 # default: every organization you can see
 *     - organizations/123456789012
 *     - folders/210987654321
 *     - projects/my-project
 *   includeApigee: true     # default: false
 * ```
 *
 * @public
 */
export const googleSourceSchema = z.looseObject({
  vendor: z.literal(VENDOR),
  scopes: z.array(scopeSchema).min(1).optional(),
  /** Import Apigee instances too, not only API Gateway. */
  includeApigee: z.boolean().default(false),
});

/**
 * Options for {@link createGoogleProvider}.
 *
 * @public
 */
export interface GoogleProviderOptions {
  /**
   * Signs the requests. Defaults to Application Default Credentials, which
   * need the Cloud Asset Viewer role on every scope.
   */
  auth?: GoogleAuthHeaders;
  /** For tests and proxies. */
  fetch?: typeof fetch;
  /** Waits between retries. Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
}

function parseSource(source: SourceConfig) {
  const result = googleSourceSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid google source: ${result.error.issues
        .map(i => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ')}`,
    );
  }
  return result.data;
}

const isActive = (asset: Asset) => {
  const { lifecycleState, state } = asset.resource?.data ?? {};
  return (lifecycleState ?? state ?? 'ACTIVE') === 'ACTIVE';
};

/** `organizations/123` and `folders/123` as they are, projects by their id. */
const accountId = (ids: ResourceIds, fullName: string) => {
  const path = fullName.replace(/^\/\/[^/]+\//, '');
  return path.startsWith('projects/') ? ids.projectOf(path)! : path;
};

function mapAccount(asset: Asset, ids: ResourceIds): DiscoveredResource {
  const data = asset.resource?.data ?? {};
  const externalId = accountId(ids, asset.name);
  const parent = asset.resource?.parent;
  return {
    vendor: VENDOR,
    type: 'account',
    externalId,
    name:
      asset.assetType === PROJECT ? externalId : data.displayName ?? externalId,
    spec: { accountId: lastSegment(externalId) },
    ...(parent && asset.assetType !== ORGANIZATION
      ? { references: { parent: { externalId: accountId(ids, parent) } } }
      : {}),
    tags: data.labels,
  };
}

/** What tells one service's URLs from another's. */
function endpointKey(url: string): string | undefined {
  if (!URL.canParse(url)) return undefined;
  const { host, pathname } = new URL(url);
  // Functions of a project share this host, and the path starts with a name.
  return host.endsWith('.cloudfunctions.net')
    ? `${host}/${pathname.split('/')[1]}`
    : host;
}

/** What each topic pushes to, for endpoints that are a service or function. */
function findSubscribers(assets: Asset[], ids: ResourceIds) {
  const byEndpoint = new Map<string, ExternalRef>();
  const addUrl = (url: string | undefined, id: string) => {
    const key = url && endpointKey(url);
    if (key) byEndpoint.set(key, { externalId: id });
  };
  for (const asset of assets) {
    if (asset.assetType === RUN_SERVICE) {
      const { status, metadata } = asset.resource?.data ?? {};
      const id = ids.fromFullName(asset.name);
      addUrl(status?.url, id);
      // A service has two URLs, and this lists both.
      const urls = metadata?.annotations?.['run.googleapis.com/urls'];
      if (urls) {
        try {
          for (const url of JSON.parse(urls)) addUrl(url, id);
        } catch {
          // Not JSON, so there's nothing more to learn from it.
        }
      }
    }
  }
  // After the services, so a function wins over the service that runs it.
  for (const asset of assets) {
    if (asset.assetType === FUNCTION) {
      const { url, serviceConfig } = asset.resource?.data ?? {};
      const id = ids.fromFullName(asset.name);
      const service = ids.relative(
        'run.googleapis.com',
        serviceConfig?.service,
      )?.externalId;
      for (const [key, ref] of byEndpoint) {
        if (ref.externalId === service) {
          byEndpoint.set(key, { externalId: id });
        }
      }
      addUrl(serviceConfig?.uri, id);
      addUrl(url, id);
    }
  }

  const subscribers = new Map<string, ExternalRef[]>();
  for (const asset of assets) {
    if (asset.assetType !== SUBSCRIPTION) continue;
    const { topic, pushConfig } = asset.resource?.data ?? {};
    const topicId = ids.relative('pubsub.googleapis.com', topic)?.externalId;
    const endpoint: string | undefined = pushConfig?.pushEndpoint;
    const key = endpoint && endpointKey(endpoint);
    const target = key ? byEndpoint.get(key) : undefined;
    if (topicId && target) {
      subscribers.set(topicId, [...(subscribers.get(topicId) ?? []), target]);
    }
  }
  return subscribers;
}

/** The VMs and clusters that firewall rules can apply to. */
function findMachines(
  assets: Asset[],
  types: ReadonlySet<string>,
  ids: ResourceIds,
): Machine[] {
  return assets.flatMap(({ assetType, name, resource }): Machine[] => {
    const data = resource?.data ?? {};
    const id = ids.fromFullName(name);
    if (assetType === INSTANCE && types.has('vm')) {
      if (data.labels && 'goog-gke-node' in data.labels) return [];
      return [
        {
          id,
          network: ids.compute(data.networkInterfaces?.[0]?.network)
            ?.externalId,
          tags: data.tags?.items ?? [],
          serviceAccounts: (data.serviceAccounts ?? []).map(
            (account: any) => account.email,
          ),
        },
      ];
    }
    if (assetType === CLUSTER && types.has('cluster')) {
      const pools: any[] = (data.nodePools ?? []).map((p: any) => p.config);
      return [
        {
          id,
          network: ids.compute(data.networkConfig?.network)?.externalId,
          tags: pools.flatMap(config => config?.tags ?? []),
          serviceAccounts: pools.flatMap(
            config => config?.serviceAccount ?? [],
          ),
        },
      ];
    }
    return [];
  });
}

/** The asset types to ask for: the ones wanted, and the ones they need. */
function assetTypesFor(
  types: ReadonlySet<string>,
  includeApigee: boolean,
): string[] {
  // Projects are always needed, to turn their numbers into ids.
  const wanted = new Set([PROJECT]);
  if (types.has('account')) wanted.add(FOLDER).add(ORGANIZATION);
  if (types.has('topic')) wanted.add(SUBSCRIPTION);
  // To tell the Cloud Run services of functions apart.
  if (types.has('container-service')) wanted.add(FUNCTION);
  for (const [assetType, mapping] of Object.entries(ASSET_MAPPINGS)) {
    if ([mapping.type, ...(mapping.otherTypes ?? [])].some(t => types.has(t))) {
      wanted.add(assetType);
    }
  }
  if (types.has('gateway')) wanted.add(ADDRESS);
  if (types.has('private-endpoint')) wanted.add(SERVICE_ATTACHMENT);
  if (!includeApigee) wanted.delete(APIGEE);

  const maybe = [...wanted].filter(type => MAYBE_UNKNOWN.test(type)).sort();
  if (!maybe.length) return [...wanted].sort();
  // Asset types can be regular expressions, which only have to match one type
  // that exists. Projects always do.
  const certain = [...wanted].filter(t => t !== PROJECT && !maybe.includes(t));
  return [
    ...certain.sort(),
    `(${[PROJECT, ...maybe].map(t => t.replace(/\./g, '\\.')).join('|')})`,
  ];
}

/**
 * Discovers Google Cloud organizations, folders, projects and their
 * resources, with Cloud Asset Inventory. Each organization, folder or project
 * the source lists is one scope, and covers everything under it.
 *
 * @public
 */
export function createGoogleProvider(
  options: GoogleProviderOptions = {},
): CloudProvider {
  let auth = options.auth;
  const client = (signal?: AbortSignal) => {
    auth ??= new GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    });
    return new GoogleClient({
      auth,
      fetch: options.fetch,
      sleep: options.sleep,
      signal,
    });
  };

  return {
    vendor: VENDOR,
    mappings: GOOGLE_MAPPINGS,

    async scopes(source, ctx): Promise<DiscoveryScope[]> {
      const { scopes } = parseSource(source);
      if (scopes) {
        return [...new Set(scopes)].map(id => ({
          id,
          description: `Google ${id}`,
        }));
      }
      const organizations = await client(ctx.signal).organizations();
      if (!organizations.length) {
        // Finding nothing would look like everything had been deleted.
        throw new Error(
          'The Google credentials can see no organization. List folders or projects in the source\'s "scopes", or grant access to an organization.',
        );
      }
      return organizations.map(({ name, displayName }) => ({
        id: name,
        description: `Google organization ${displayName ?? name} (${name})`,
      }));
    },

    async *discover(source, scope, ctx): AsyncGenerator<DiscoveredResource> {
      const types = new Set<string>(ctx.types);
      const assets: Asset[] = [];
      for await (const asset of client(ctx.signal).assets(
        scope.id,
        assetTypesFor(types, parseSource(source).includeApigee),
      )) {
        assets.push(asset);
      }

      const projectIds = new Map<string, string>();
      const inactive = new Set<string>();
      for (const asset of assets) {
        const projectId = asset.resource?.data?.projectId;
        if (asset.assetType !== PROJECT || !projectId) continue;
        projectIds.set(lastSegment(asset.name), projectId);
        if (!isActive(asset)) inactive.add(projectId);
      }
      const ids = new ResourceIds(projectIds);
      const index: ScopeIndex = {
        ids,
        subscribers: findSubscribers(assets, ids),
        functionServices: new Set(
          assets
            .filter(a => a.assetType === FUNCTION)
            .map(a =>
              ids.relative(
                'run.googleapis.com',
                a.resource?.data?.serviceConfig?.service,
              ),
            )
            .flatMap(ref => (ref ? [ref.externalId] : [])),
        ),
        identities: types.has('identity'),
        addresses: new Map(
          assets
            .filter(a => a.assetType === ADDRESS && a.resource?.data?.address)
            .map(a => [ids.fromFullName(a.name), a.resource!.data!.address]),
        ),
        attachments: new Map(
          assets.flatMap(a => {
            if (a.assetType !== SERVICE_ATTACHMENT) return [];
            const rule = ids.compute(
              a.resource?.data?.targetService ??
                a.resource?.data?.producerForwardingRule,
            );
            return rule ? [[ids.fromFullName(a.name), rule] as const] : [];
          }),
        ),
        machines: findMachines(assets, types, ids),
      };

      for (const asset of assets) {
        if ([PROJECT, FOLDER, ORGANIZATION].includes(asset.assetType)) {
          if (types.has('account') && isActive(asset)) {
            yield mapAccount(asset, ids);
          }
          continue;
        }
        const mapping = ASSET_MAPPINGS[asset.assetType];
        if (!mapping) continue;
        const data = asset.resource?.data ?? {};
        const mapped = mapping.map(data, asset, index);
        if (!mapped || !types.has(mapped.type ?? mapping.type)) continue;

        // Buckets have no project in their name, but it is their parent.
        const project =
          ids.projectOf(asset.name) ??
          ids.projectOf(asset.resource?.parent ?? '');
        if (project && inactive.has(project)) continue;

        yield {
          vendor: VENDOR,
          type: mapping.type,
          externalId: ids.fromFullName(asset.name),
          region: regionOf(asset.resource?.location),
          ...(project
            ? { accountAlias: project, account: { externalId: project } }
            : {}),
          ...mapped,
          name: mapped.name || lastSegment(asset.name),
        };
      }
    },
  };
}

import { DescribeRegionsCommand, EC2Client } from '@aws-sdk/client-ec2';
import {
  ResourceGroupsTaggingAPIClient,
  paginateGetResources,
} from '@aws-sdk/client-resource-groups-tagging-api';
import {
  CloudProvider,
  DiscoveredResource,
  DiscoveryContext,
  DiscoveryScope,
  SourceConfig,
  slugify,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import { z } from 'zod';
import { GLOBAL_SCANNERS, globalRegion } from './global';
import { AWS_MAPPINGS } from './mappings';
import { Organization, readOrganization } from './organization';
import {
  REGIONAL_SCANNERS,
  RegionContext,
  readEksClusters,
  readEventSources,
  readInstances,
  readKeys,
  readLoadBalancers,
  readNetworks,
} from './regional';
import { AwsCredentials, ClientConfig, Session, Sessions } from './session';
import { Found, all, toTags } from './util';

const VENDOR = 'aws';
const DEFAULT_ROLE = 'OrganizationAccountAccessRole';
/** How many scopes are scanned at once. */
const PARALLEL_SCOPES = 12;

const accountId = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(
    z.string().regex(/^\d{12}$/, 'must be a 12 digit account id, in quotes'),
  );

/**
 * The options of an AWS source.
 *
 * ```yaml
 * - vendor: aws
 *   accounts:               # default: every account of the organization
 *     - '123456789012'
 *     - { id: '210987654321', alias: prod }
 *   role: Importer          # default: OrganizationAccountAccessRole
 *   regions: [us-east-1]    # default: every region that is on by default
 *   includeDefaultVpcs: true # default: false
 *   includeFsx: true        # default: false
 * ```
 *
 * @public
 */
export const awsSourceSchema = z.looseObject({
  vendor: z.literal(VENDOR),
  accounts: z
    .array(
      // An id alone is short for an object, and gives clearer errors as one.
      z.preprocess(
        account =>
          ['string', 'number'].includes(typeof account)
            ? { id: account }
            : account,
        z.object({
          id: accountId,
          /** Prefixes the account's resource names. Defaults to its name. */
          alias: z.string().trim().min(1).optional(),
        }),
      ),
    )
    .min(1)
    .optional(),
  role: z
    .string()
    .regex(/^[\w+=,.@/-]+$/, 'must be the name of a role')
    .default(DEFAULT_ROLE),
  regions: z
    .array(z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/, 'must be a region'))
    .min(1)
    .optional(),
  includeDefaultVpcs: z.boolean().default(false),
  /** Import FSx file systems too, not only EFS. */
  includeFsx: z.boolean().default(false),
});

/**
 * Options for {@link createAwsProvider}.
 *
 * @public
 */
export interface AwsProviderOptions {
  /**
   * The credentials to start with. Defaults to the AWS SDK's own chain:
   * environment variables, `AWS_PROFILE`, SSO, and the roles of containers.
   */
  credentials?: AwsCredentials;
  /** For calls that aren't about a region. Defaults to `us-east-1`. */
  region?: string;
}

function parseSource(source: SourceConfig) {
  const result = awsSourceSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid aws source: ${result.error.issues
        .map(i => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ')}`,
    );
  }
  return result.data;
}

/** Calls a function once, when its result is first needed. */
function once<T>(fn: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined;
  return () => {
    result ??= fn();
    return result;
  };
}

/** Tags of most services, by ARN, in one listing. */
async function readTags(config: ClientConfig) {
  const client = new ResourceGroupsTaggingAPIClient(config);
  const resources = await all(
    paginateGetResources({ client }, { ResourcesPerPage: 100 }),
    page => page.ResourceTagMappingList,
  );
  return new Map(resources.map(r => [r.ResourceARN!, toTags(r.Tags)]));
}

/**
 * Discovers AWS organizations, their units and accounts, and the resources in
 * each account. The organization is one scope, and so are every account and
 * region, and what each account has outside regions.
 *
 * @public
 */
export function createAwsProvider(
  options: AwsProviderOptions = {},
): CloudProvider {
  type Scan = () => Promise<DiscoveredResource[]>;
  /** What `scopes` planned, in order, and the scans that have started. */
  let plan: { id: string; scan: Scan }[] = [];
  let started = new Map<string, Promise<DiscoveredResource[]>>();

  async function scanGlobal(
    session: Session,
    types: ReadonlySet<string>,
  ): Promise<Found[]> {
    const scanners = Object.entries(GLOBAL_SCANNERS).filter(([type]) =>
      types.has(type),
    );
    const [tags, ...found] = await Promise.all([
      readTags(session.config(globalRegion(session.partition))),
      ...scanners.map(([, scan]) => scan(session)),
    ]);
    return found.flat().map(r => ({ tags: tags.get(r.externalId), ...r }));
  }

  async function scanRegion(
    session: Session,
    region: string,
    types: ReadonlySet<string>,
    include: Pick<RegionContext, 'includeDefaultVpcs' | 'includeFsx'>,
  ): Promise<Found[]> {
    const config = session.config(region);
    const ctx: RegionContext = {
      config,
      types,
      includeDefaultVpcs: include.includeDefaultVpcs,
      includeFsx: include.includeFsx,
      arn: service =>
        `arn:${session.partition}:${service}:${region}:${session.accountId}`,
      networks: once(() => readNetworks(ctx)),
      keys: once(() => readKeys(ctx)),
      instances: once(() => readInstances(ctx)),
      loadBalancers: once(() => readLoadBalancers(ctx)),
      eksClusters: once(() => readEksClusters(ctx)),
      eventSources: once(() => readEventSources(ctx)),
    };
    const scanners = Object.entries(REGIONAL_SCANNERS).filter(([type]) =>
      types.has(type),
    );
    const [tags, ...found] = await Promise.all([
      readTags(config),
      ...scanners.map(([, scan]) => scan(ctx)),
    ]);
    return found
      .flat()
      .map(r => ({ region, tags: tags.get(r.externalId), ...r }));
  }

  async function defaultRegions(sessions: Sessions): Promise<string[]> {
    const { Regions } = await new EC2Client(sessions.baseConfig()).send(
      new DescribeRegionsCommand({
        Filters: [{ Name: 'opt-in-status', Values: ['opt-in-not-required'] }],
      }),
    );
    return (Regions ?? []).map(r => r.RegionName!).sort();
  }

  async function planScopes(source: SourceConfig, ctx: DiscoveryContext) {
    const parsed = parseSource(source);
    const types = new Set<string>(ctx.types);
    const sessions = new Sessions(
      options.region ?? 'us-east-1',
      options.credentials,
    );
    const own = await sessions.caller();

    let organization: Organization | undefined;
    if (!parsed.accounts) {
      try {
        organization = await readOrganization(sessions.baseConfig());
      } catch (e) {
        throw new Error(
          `Could not read the AWS organization: ${
            (e as Error).message
          } Use credentials of the management account, or list the source's "accounts".`,
        );
      }
    }
    const accounts = parsed.accounts
      ? parsed.accounts.map(({ id, alias }) => ({ id, name: alias ?? id }))
      : organization?.accounts ?? [{ id: own.accountId, name: own.accountId }];

    const planned: (DiscoveryScope & { scan: Scan })[] = [];
    if (types.has('account')) {
      const resources: Found[] =
        organization?.resources ??
        accounts.map(({ id, name }) => ({
          type: 'account',
          externalId: id,
          name,
          spec: { accountId: id },
        }));
      planned.push({
        id: 'accounts',
        description: 'AWS accounts',
        scan: async () => resources.map(r => ({ vendor: VENDOR, ...r })),
      });
    }

    const isWanted = (scanners: object) =>
      Object.keys(scanners).some(type => types.has(type));
    const regions = isWanted(REGIONAL_SCANNERS)
      ? parsed.regions ?? (await defaultRegions(sessions))
      : [];
    const inAccount =
      (
        { id, name }: { id: string; name: string },
        scan: (session: Session) => Promise<Found[]>,
      ): Scan =>
      async () => {
        const alias = slugify(name) || id;
        const session = await sessions.open(id, alias, parsed.role);
        return (await scan(session)).map(r => ({
          vendor: VENDOR,
          accountAlias: alias,
          account: { externalId: id },
          ...r,
        }));
      };
    if (isWanted(GLOBAL_SCANNERS)) {
      for (const account of accounts) {
        planned.push({
          id: `${account.id}/global`,
          description: `AWS account ${account.name} (${account.id}), global services`,
          scan: inAccount(account, session => scanGlobal(session, types)),
        });
      }
    }
    // By region, so that accounts reuse each other's connections, and so that
    // no account gets many requests at once.
    for (const region of new Set(regions)) {
      for (const account of accounts) {
        planned.push({
          id: `${account.id}/${region}`,
          description: `AWS account ${account.name} (${account.id}) in ${region}`,
          scan: inAccount(account, session =>
            scanRegion(session, region, types, parsed),
          ),
        });
      }
    }
    return planned;
  }

  /** The importer asks for one scope at a time, so start the next ones too. */
  function startFrom(id: string) {
    const index = plan.findIndex(p => p.id === id);
    if (index < 0) throw new Error(`Unknown AWS scope ${id}`);
    for (const next of plan.slice(index, index + PARALLEL_SCOPES)) {
      if (started.has(next.id)) continue;
      const scan = next.scan();
      scan.catch(() => {}); // Reported when the importer gets to it.
      started.set(next.id, scan);
    }
    return started.get(id)!;
  }

  return {
    vendor: VENDOR,
    mappings: AWS_MAPPINGS,

    async scopes(source, ctx): Promise<DiscoveryScope[]> {
      const planned = await planScopes(source, ctx);
      plan = planned;
      started = new Map();
      return planned.map(({ id, description }) => ({ id, description }));
    },

    async *discover(_source, scope, ctx): AsyncGenerator<DiscoveredResource> {
      ctx.signal?.throwIfAborted();
      yield* await startFrom(scope.id);
    },
  };
}

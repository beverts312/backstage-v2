import {
  APIGatewayClient,
  paginateGetResources,
  paginateGetRestApis,
  paginateGetVpcLinks,
} from '@aws-sdk/client-api-gateway';
import {
  ApiGatewayV2Client,
  GetApiMappingsCommand,
  GetApisCommand,
  GetDomainNamesCommand,
  GetIntegrationsCommand,
} from '@aws-sdk/client-apigatewayv2';
import type { RegionContext, Scanner } from './regional';
import { Found, all, functionArn, mapLimit, nonEmpty, ref, refs } from './util';

/** API Gateway allows few requests a second. */
const PARALLEL = 2;

/** Every item of a v2 call. That client has no paginators. */
async function everyPage<T>(
  get: (NextToken?: string) => Promise<{ Items?: T[]; NextToken?: string }>,
): Promise<T[]> {
  const items: T[] = [];
  let token: string | undefined;
  do {
    const page = await get(token);
    items.push(...(page.Items ?? []));
    token = page.NextToken || undefined;
  } while (token);
  return items;
}

/** The custom domains of each API, REST ones included, by its id. */
async function readDomains(client: ApiGatewayV2Client) {
  const domains = await everyPage(NextToken =>
    client.send(new GetDomainNamesCommand({ NextToken })),
  );
  const byApi = new Map<string, Set<string>>();
  await mapLimit(
    domains,
    async ({ DomainName }) => {
      const mappings = await everyPage(NextToken =>
        client.send(new GetApiMappingsCommand({ DomainName, NextToken })),
      );
      for (const { ApiId } of mappings) {
        byApi.set(ApiId!, (byApi.get(ApiId!) ?? new Set()).add(DomainName!));
      }
    },
    PARALLEL,
  );
  return byApi;
}

/** Finds the load balancer a URL is for, when they are imported. */
async function loadBalancersByHost(ctx: RegionContext) {
  const listed = ctx.types.has('load-balancer')
    ? await ctx.loadBalancers()
    : [];
  const byHost = new Map(
    listed.map(lb => [lb.DNSName?.toLowerCase(), lb.LoadBalancerArn!]),
  );
  return (uri: string) =>
    byHost.get(/^https?:\/\/([^/:]+)/.exec(uri)?.[1].toLowerCase());
}

/** The function in an integration's URI, which wraps its ARN in REST APIs. */
const lambdaOf = (uri: string) => {
  const arn = /arn:[^:]+:lambda:[^:]+:\d+:function:[^/]+/.exec(uri)?.[0];
  return arn && functionArn(arn);
};

/** `…:listener/net/api/1/2` → `…:loadbalancer/net/api/1`. */
const listenerOwner = (uri: string) => {
  const match =
    /^(arn:[^:]+:elasticloadbalancing:[^:]+:\d+):listener\/((?:app|net)\/[^/]+\/[^/]+)\//.exec(
      uri,
    );
  return match ? `${match[1]}:loadbalancer/${match[2]}` : undefined;
};

async function restApis(
  ctx: RegionContext,
  domains: Map<string, Set<string>>,
): Promise<Found[]> {
  const client = new APIGatewayClient(ctx.config);
  const apis = await all(
    paginateGetRestApis({ client }, { limit: 500 }),
    page => page.items,
  );
  if (!apis.length) return [];
  const [links, byHost, region] = await Promise.all([
    all(paginateGetVpcLinks({ client }, { limit: 500 }), page => page.items),
    loadBalancersByHost(ctx),
    ctx.config.region,
  ]);
  const linkTargets = new Map(links.map(l => [l.id, l.targetArns ?? []]));
  const [, partition] = ctx.arn('apigateway').split(':');
  const suffix = partition === 'aws-cn' ? 'amazonaws.com.cn' : 'amazonaws.com';
  return mapLimit(
    apis,
    async api => {
      const resources = await all(
        paginateGetResources(
          { client },
          { restApiId: api.id, embed: ['methods'], limit: 500 },
        ),
        page => page.items,
      );
      const integrations = resources
        .flatMap(r => Object.values(r.resourceMethods ?? {}))
        .flatMap(m => m.methodIntegration ?? []);
      return {
        type: 'api-gateway',
        externalId: `arn:${partition}:apigateway:${region}::/restapis/${api.id}`,
        name: api.name || api.id!,
        spec: {
          protocol: 'rest',
          endpoint: api.disableExecuteApiEndpoint
            ? undefined
            : `https://${api.id}.execute-api.${region}.${suffix}`,
          domains: nonEmpty([...(domains.get(api.id!) ?? [])].sort()),
        },
        references: refs({
          backends: integrations.flatMap(i => {
            const uri = i.uri ?? '';
            const linked = i.integrationTarget
              ? [i.integrationTarget]
              : linkTargets.get(i.connectionId) ?? [];
            return [lambdaOf(uri) ?? byHost(uri), ...linked].map(id => ref(id));
          }),
        }),
        tags: api.tags,
      };
    },
    PARALLEL,
  );
}

async function httpApis(
  ctx: RegionContext,
  client: ApiGatewayV2Client,
  domains: Map<string, Set<string>>,
): Promise<Found[]> {
  const apis = await everyPage(NextToken =>
    client.send(new GetApisCommand({ NextToken })),
  );
  if (!apis.length) return [];
  const byHost = await loadBalancersByHost(ctx);
  const [, partition] = ctx.arn('apigateway').split(':');
  return mapLimit(
    apis,
    async api => {
      const integrations = await everyPage(NextToken =>
        client.send(
          new GetIntegrationsCommand({ ApiId: api.ApiId, NextToken }),
        ),
      );
      return {
        type: 'api-gateway',
        externalId: `arn:${partition}:apigateway:${ctx.config.region}::/apis/${api.ApiId}`,
        name: api.Name || api.ApiId!,
        spec: {
          protocol: api.ProtocolType?.toLowerCase(),
          endpoint: api.DisableExecuteApiEndpoint ? undefined : api.ApiEndpoint,
          domains: nonEmpty([...(domains.get(api.ApiId!) ?? [])].sort()),
        },
        references: refs({
          backends: integrations.map(({ IntegrationUri: uri = '' }) =>
            ref(lambdaOf(uri) ?? listenerOwner(uri) ?? byHost(uri)),
          ),
        }),
        tags: api.Tags,
      };
    },
    PARALLEL,
  );
}

/** REST, HTTP and WebSocket APIs of API Gateway. */
export const apiGateways: Scanner = async ctx => {
  const client = new ApiGatewayV2Client(ctx.config);
  const domains = await readDomains(client);
  return (
    await Promise.all([restApis(ctx, domains), httpApis(ctx, client, domains)])
  ).flat();
};

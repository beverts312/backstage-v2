import {
  DescribeVpnGatewaysCommand,
  EC2Client,
  IpPermission,
  SecurityGroup,
  paginateDescribeInternetGateways,
  paginateDescribeNatGateways,
  paginateDescribeSecurityGroups,
  paginateDescribeTransitGatewayAttachments,
  paginateDescribeTransitGateways,
  paginateDescribeVpcEndpointServiceConfigurations,
  paginateDescribeVpcEndpoints,
} from '@aws-sdk/client-ec2';
import {
  DescribeFirewallCommand,
  NetworkFirewallClient,
  paginateListFirewallPolicies,
  paginateListFirewalls,
} from '@aws-sdk/client-network-firewall';
import {
  FirewallRule,
  normalizeFirewallRules,
} from '@beverts312/backstage-plugin-cloud-resources-import';
import type { RegionContext, Scanner } from './regional';
import { Found, all, mapLimit, nonEmpty, ref, refs, toTags } from './util';

const GONE = ['deleted', 'deleting', 'failed'];

const ownerOf = (ctx: RegionContext) => ctx.arn('ec2').split(':')[4];

/** Internet, NAT, virtual private and transit gateways. */
export const gateways: Scanner = async ctx => {
  const client = new EC2Client(ctx.config);
  const [internet, nat, vpn, transit, attachments, networks] =
    await Promise.all([
      all(
        paginateDescribeInternetGateways({ client }, {}),
        page => page.InternetGateways,
      ),
      all(
        paginateDescribeNatGateways({ client }, {}),
        page => page.NatGateways,
      ),
      client.send(new DescribeVpnGatewaysCommand({})),
      all(
        paginateDescribeTransitGateways({ client }, {}),
        page => page.TransitGateways,
      ),
      all(
        paginateDescribeTransitGatewayAttachments({ client }, {}),
        page => page.TransitGatewayAttachments,
      ),
      ctx.networks(),
    ]);
  const own = ownerOf(ctx);
  /** Only attached to VPCs that aren't imported, such as the default one. */
  const isLeftOut = (vpcs: (string | undefined)[]) =>
    vpcs.length > 0 && !vpcs.some(networks.network);
  const found: Found[] = [];

  for (const g of internet) {
    const vpcs = (g.Attachments ?? []).map(a => a.VpcId);
    if ((g.OwnerId && g.OwnerId !== own) || isLeftOut(vpcs)) continue;
    const tags = toTags(g.Tags);
    found.push({
      type: 'gateway',
      externalId: `${ctx.arn('ec2')}:internet-gateway/${g.InternetGatewayId}`,
      name: tags.Name || g.InternetGatewayId!,
      spec: { gatewayType: 'internet' },
      references: refs({ networks: vpcs.map(networks.network) }),
      tags,
    });
  }
  for (const g of nat) {
    if (GONE.includes(g.State ?? '')) continue;
    const tags = toTags(g.Tags);
    found.push({
      type: 'gateway',
      externalId: `${ctx.arn('ec2')}:natgateway/${g.NatGatewayId}`,
      name: tags.Name || g.NatGatewayId!,
      spec: {
        gatewayType: 'nat',
        // Regional ones get and lose addresses by themselves.
        publicIps:
          g.AvailabilityMode === 'regional'
            ? undefined
            : nonEmpty(
                (g.NatGatewayAddresses ?? [])
                  .flatMap(a => a.PublicIp ?? [])
                  .sort(),
              ),
      },
      references: refs({
        networks: [networks.network(g.VpcId)],
        subnet: networks.subnet(g.SubnetId),
      }),
      tags,
    });
  }
  for (const g of vpn.VpnGateways ?? []) {
    if (GONE.includes(g.State ?? '')) continue;
    const vpcs = (g.VpcAttachments ?? [])
      .filter(a => a.State === 'attached')
      .map(a => a.VpcId);
    const tags = toTags(g.Tags);
    found.push({
      type: 'gateway',
      externalId: `${ctx.arn('ec2')}:vpn-gateway/${g.VpnGatewayId}`,
      name: tags.Name || g.VpnGatewayId!,
      spec: { gatewayType: 'vpn' },
      references: refs({ networks: vpcs.map(networks.network) }),
      tags,
    });
  }
  for (const g of transit) {
    // Ones shared from another account are imported there.
    if (GONE.includes(g.State ?? '') || g.OwnerId !== own) continue;
    const tags = toTags(g.Tags);
    found.push({
      type: 'gateway',
      externalId: g.TransitGatewayArn!,
      name: tags.Name || g.TransitGatewayId!,
      spec: { gatewayType: 'transit' },
      references: refs({
        networks: attachments
          .filter(
            a =>
              a.TransitGatewayId === g.TransitGatewayId &&
              a.ResourceType === 'vpc' &&
              ['available', 'modifying'].includes(a.State ?? ''),
          )
          .map(a => networks.networkOf(a.ResourceId, a.ResourceOwnerId)),
      }),
      tags,
    });
  }
  return found;
};

function portsOf({ IpProtocol, FromPort, ToPort }: IpPermission) {
  // For ICMP these are a type and code.
  if (!['tcp', 'udp'].includes(IpProtocol ?? '')) return undefined;
  if (FromPort === undefined || (FromPort === 0 && ToPort === 65535)) {
    return undefined;
  }
  return FromPort === ToPort ? `${FromPort}` : `${FromPort}-${ToPort}`;
}

/** A security group's rules: one for each protocol, port range and peer. */
function securityGroupRules(group: SecurityGroup) {
  const toRules = (
    direction: 'ingress' | 'egress',
    permissions: IpPermission[] = [],
  ) =>
    permissions.flatMap((permission): FirewallRule[] => {
      const base = {
        direction,
        action: 'allow' as const,
        protocol:
          permission.IpProtocol === '-1' ? 'all' : permission.IpProtocol,
        ports: portsOf(permission),
      };
      const cidrs = new Map<string, string[]>();
      const addCidr = (cidr: string, description = '') =>
        cidrs.set(description, [...(cidrs.get(description) ?? []), cidr]);
      permission.IpRanges?.forEach(r => addCidr(r.CidrIp!, r.Description));
      permission.Ipv6Ranges?.forEach(r => addCidr(r.CidrIpv6!, r.Description));

      // The model has no field for these, and without a word a rule for one
      // group would look like a rule for everything.
      const peers = [
        ...(permission.UserIdGroupPairs ?? []).map(p => ({
          id: p.GroupId,
          text: p.Description,
        })),
        ...(permission.PrefixListIds ?? []).map(p => ({
          id: p.PrefixListId,
          text: p.Description,
        })),
      ];
      const word = direction === 'ingress' ? 'from' : 'to';
      return [
        ...[...cidrs].map(([description, cidrBlocks]) => ({
          ...base,
          cidrBlocks,
          description,
        })),
        ...peers.map(({ id, text }) => ({
          ...base,
          description: text ? `${text} (${word} ${id})` : `${word} ${id}`,
        })),
      ];
    });
  return normalizeFirewallRules([
    ...toRules('ingress', group.IpPermissions),
    ...toRules('egress', group.IpPermissionsEgress),
  ]);
}

const securityGroups: Scanner = async ctx => {
  const client = new EC2Client(ctx.config);
  const { types } = ctx;
  const [groups, instances, loadBalancers, clusters, networks] =
    await Promise.all([
      all(
        paginateDescribeSecurityGroups({ client }, {}),
        page => page.SecurityGroups,
      ),
      // Only what is imported too, as the rest has no entity to refer to.
      types.has('vm') ? ctx.instances() : [],
      types.has('load-balancer') ? ctx.loadBalancers() : [],
      types.has('cluster') ? ctx.eksClusters() : [],
      ctx.networks(),
    ]);
  const members = new Map<string, string[]>();
  const add = (group: string | undefined, id: string) => {
    if (group) members.set(group, [...(members.get(group) ?? []), id]);
  };
  for (const i of instances) {
    const id = `${ctx.arn('ec2')}:instance/${i.InstanceId}`;
    i.SecurityGroups?.forEach(g => add(g.GroupId, id));
  }
  for (const lb of loadBalancers) {
    lb.SecurityGroups?.forEach(g => add(g, lb.LoadBalancerArn!));
  }
  for (const c of clusters) {
    const vpc = c.resourcesVpcConfig;
    for (const group of new Set([
      ...(vpc?.securityGroupIds ?? []),
      vpc?.clusterSecurityGroupId,
    ])) {
      add(group, c.arn!);
    }
  }
  const own = ownerOf(ctx);
  return groups
    .filter(g => g.GroupName !== 'default' && (g.OwnerId ?? own) === own)
    .map(g => ({
      type: 'firewall',
      externalId: `${ctx.arn('ec2')}:security-group/${g.GroupId}`,
      name: g.GroupName ?? g.GroupId!,
      spec: { rules: securityGroupRules(g) },
      references: refs({
        appliesTo: members.get(g.GroupId!)?.map(id => ref(id)),
        network: networks.network(g.VpcId),
      }),
      tags: toTags(g.Tags),
    }));
};

const networkFirewallPolicies: Scanner = async ctx => {
  const client = new NetworkFirewallClient(ctx.config);
  const own = `:${ownerOf(ctx)}:`;
  const policies = (
    await all(
      paginateListFirewallPolicies({ client }, {}),
      page => page.FirewallPolicies,
    )
  ).filter(p => p.Arn!.includes(own)); // others are shared with this account
  if (!policies.length) return [];
  const [listed, networks] = await Promise.all([
    all(paginateListFirewalls({ client }, {}), page => page.Firewalls),
    ctx.networks(),
  ]);
  const firewallsHere = await mapLimit(
    listed,
    async ({ FirewallArn }) =>
      (
        await client.send(new DescribeFirewallCommand({ FirewallArn }))
      ).Firewall,
  );
  return policies.map(p => ({
    type: 'firewall',
    externalId: p.Arn!,
    name: p.Name!,
    references: refs({
      appliesTo: firewallsHere
        .filter(f => f?.FirewallPolicyArn === p.Arn)
        .map(f => networks.network(f?.VpcId)),
    }),
  }));
};

/** Security groups, and the policies of Network Firewall. */
export const firewalls: Scanner = async ctx =>
  (
    await Promise.all([securityGroups(ctx), networkFirewallPolicies(ctx)])
  ).flat();

/** Interface endpoints (PrivateLink). */
export const privateEndpoints: Scanner = async ctx => {
  const client = new EC2Client(ctx.config);
  const own = ownerOf(ctx);
  const endpoints = (
    await all(
      paginateDescribeVpcEndpoints(
        { client },
        { Filters: [{ Name: 'vpc-endpoint-type', Values: ['Interface'] }] },
      ),
      page => page.VpcEndpoints,
    )
  ).filter(
    e =>
      // Services such as RDS Proxy make some for themselves.
      !e.RequesterManaged &&
      (e.OwnerId ?? own) === own &&
      !['deleted', 'deleting', 'failed', 'expired', 'rejected'].includes(
        (e.State ?? '').toLowerCase(),
      ),
  );
  if (!endpoints.length) return [];
  const [services, networks] = await Promise.all([
    all(
      paginateDescribeVpcEndpointServiceConfigurations({ client }, {}),
      page => page.ServiceConfigurations,
    ),
    ctx.networks(),
  ]);
  const providers = new Map(
    services.map(s => [
      s.ServiceName,
      [
        ...(s.NetworkLoadBalancerArns ?? []),
        ...(s.GatewayLoadBalancerArns ?? []),
      ].sort()[0],
    ]),
  );
  return endpoints.map(e => {
    const tags = toTags(e.Tags);
    return {
      type: 'private-endpoint',
      externalId: `${ctx.arn('ec2')}:vpc-endpoint/${e.VpcEndpointId}`,
      // `com.amazonaws.us-east-1.sqs` says more than an id.
      name:
        tags.Name || `${e.ServiceName?.split('.').pop()}-${e.VpcEndpointId}`,
      spec: {
        // The regional name. Those of single zones are longer.
        dnsName: (e.DnsEntries ?? [])
          .flatMap(d => d.DnsName ?? [])
          .filter(name => name.startsWith(`${e.VpcEndpointId}-`))
          .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0],
      },
      references: refs({
        service: ref(providers.get(e.ServiceName)),
        // The model has room for one, so always take the same one.
        subnet: [...(e.SubnetIds ?? [])]
          .sort()
          .map(networks.subnet)
          .find(Boolean),
        network: networks.network(e.VpcId),
      }),
      tags,
    };
  });
};

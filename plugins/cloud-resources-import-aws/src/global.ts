import {
  CloudFrontClient,
  paginateListDistributions,
} from '@aws-sdk/client-cloudfront';
import { IAMClient, paginateListRoles } from '@aws-sdk/client-iam';
import {
  GetHostedZoneCommand,
  HostedZone,
  ListResourceRecordSetsCommand,
  ResourceRecordSet,
  Route53Client,
  paginateListHostedZones,
} from '@aws-sdk/client-route-53';
import {
  GetBucketEncryptionCommand,
  GetBucketTaggingCommand,
  GetBucketVersioningCommand,
  GetPublicAccessBlockCommand,
  S3Client,
  paginateListBuckets,
} from '@aws-sdk/client-s3';
import { Session } from './session';
import {
  Found,
  all,
  lastSegment,
  mapLimit,
  nonEmpty,
  ref,
  refs,
  toTags,
  unlessError,
} from './util';

/** Where the APIs of global services are. */
export const globalRegion = (partition: string) =>
  ({ 'aws-cn': 'cn-north-1', 'aws-us-gov': 'us-gov-west-1' }[partition] ??
  'us-east-1');

async function buckets({ config, partition }: Session): Promise<Found[]> {
  const home = globalRegion(partition);
  const listed = await all(
    // With a page size, S3 also returns each bucket's region.
    paginateListBuckets(
      { client: new S3Client(config(home)) },
      { MaxBuckets: 1000 },
    ),
    page => page.Buckets,
  );
  const clients = new Map<string, S3Client>();
  return mapLimit(listed, async ({ Name, BucketRegion }) => {
    const Bucket = Name!;
    const region = BucketRegion ?? home;
    const client = clients.get(region) ?? new S3Client(config(region));
    clients.set(region, client);
    const [versioning, block, encryption, tagging] = await Promise.all([
      client.send(new GetBucketVersioningCommand({ Bucket })),
      unlessError(
        client.send(new GetPublicAccessBlockCommand({ Bucket })),
        'NoSuchPublicAccessBlockConfiguration',
      ),
      unlessError(
        client.send(new GetBucketEncryptionCommand({ Bucket })),
        'ServerSideEncryptionConfigurationNotFoundError',
      ),
      unlessError(
        client.send(new GetBucketTaggingCommand({ Bucket })),
        'NoSuchTagSet',
      ),
    ]);
    const rules = block?.PublicAccessBlockConfiguration;
    const blocked =
      rules?.BlockPublicAcls &&
      rules.IgnorePublicAcls &&
      rules.BlockPublicPolicy &&
      rules.RestrictPublicBuckets;
    const key =
      encryption?.ServerSideEncryptionConfiguration?.Rules?.[0]
        ?.ApplyServerSideEncryptionByDefault?.KMSMasterKeyID;
    return {
      type: 'bucket',
      externalId: `arn:${partition}:s3:::${Bucket}`,
      name: Bucket,
      region,
      spec: {
        versioning: versioning.Status === 'Enabled',
        // Otherwise only the bucket's policy and ACLs can tell.
        publicAccess: blocked ? false : undefined,
      },
      // Only an ARN says which key it is without asking KMS in that region.
      references: refs({
        encryptionKey: key?.includes(':key/') ? ref(key) : undefined,
      }),
      tags: toTags(tagging?.TagSet),
    };
  });
}

const hostedZones = (client: Route53Client) =>
  all(paginateListHostedZones({ client }, {}), page => page.HostedZones);

const zoneArn = (partition: string, zone: HostedZone) =>
  `arn:${partition}:route53:::hostedzone/${lastSegment(zone.Id!)}`;

async function dnsZones({ config, partition }: Session): Promise<Found[]> {
  const client = new Route53Client(config(globalRegion(partition)));
  const zones = await hostedZones(client);
  // Route 53 allows five requests a second in each account.
  return mapLimit(
    zones,
    async zone => {
      const isPrivate = zone.Config?.PrivateZone ?? false;
      const details = isPrivate
        ? undefined
        : await client.send(new GetHostedZoneCommand({ Id: zone.Id }));
      const domain = zone.Name!.replace(/\.$/, '');
      return {
        type: 'dns-zone',
        externalId: zoneArn(partition, zone),
        name: domain,
        spec: {
          domain,
          visibility: isPrivate ? 'private' : 'public',
          nameservers: nonEmpty(
            [...(details?.DelegationSet?.NameServers ?? [])].sort(),
          ),
        },
      };
    },
    2,
  );
}

/** `\052.example.com.` → `*.example.com`: Route 53 escapes some characters. */
const domainName = (name: string) =>
  name
    .replace(/\\([0-7]{3})/g, (_, code) =>
      String.fromCharCode(parseInt(code, 8)),
    )
    .replace(/\.$/, '');

function routingPolicy(set: ResourceRecordSet): string | undefined {
  if (set.Weight !== undefined) return 'weighted';
  if (set.Region) return 'latency';
  if (set.Failover) return 'failover';
  if (set.GeoLocation) return 'geolocation';
  if (set.GeoProximityLocation) return 'geoproximity';
  if (set.CidrRoutingConfig) return 'ip-based';
  if (set.MultiValueAnswer) return 'multivalue';
  return undefined;
}

/** Record types whose values end in a host name, which may have a final dot. */
const HOST_TYPES = new Set(['CNAME', 'MX', 'NS', 'PTR', 'SRV']);

const S3_WEBSITE = /^s3-website[.-][a-z0-9-]+\.amazonaws\.com/;

/** Every record set of a zone. The SDK has no paginator for these. */
async function recordSets(client: Route53Client, zone: HostedZone) {
  const sets: ResourceRecordSet[] = [];
  let start = {};
  for (;;) {
    const page = await client.send(
      new ListResourceRecordSetsCommand({ HostedZoneId: zone.Id, ...start }),
    );
    sets.push(...(page.ResourceRecordSets ?? []));
    if (!page.IsTruncated) return sets;
    start = {
      StartRecordName: page.NextRecordName,
      StartRecordType: page.NextRecordType,
      StartRecordIdentifier: page.NextRecordIdentifier,
    };
  }
}

async function dnsRecords({ config, partition }: Session): Promise<Found[]> {
  const client = new Route53Client(config(globalRegion(partition)));
  const zones = await hostedZones(client);
  const found = await mapLimit(
    zones,
    async zone => {
      const apex = domainName(zone.Name!);
      const arn = zoneArn(partition, zone);
      return (await recordSets(client, zone)).flatMap((set): Found[] => {
        const domain = domainName(set.Name!);
        const recordType = set.Type!;
        // Every zone has these. The zone's `nameservers` covers the NS one.
        if (domain === apex && ['SOA', 'NS'].includes(recordType)) return [];
        const id = set.SetIdentifier;
        const alias =
          set.AliasTarget?.DNSName && domainName(set.AliasTarget.DNSName);
        const values = alias
          ? [alias]
          : (set.ResourceRecords ?? []).map(({ Value }) =>
              HOST_TYPES.has(recordType) ? Value!.replace(/\.$/, '') : Value!,
            );
        return [
          {
            type: 'dns-record',
            externalId: [
              `${arn}/recordset/${domain}/${recordType}`,
              ...(id ? [encodeURIComponent(id)] : []),
            ].join('/'),
            name: [domain, recordType, id].filter(Boolean).join(' '),
            spec: {
              domain,
              recordType,
              values: nonEmpty(values.sort()),
              ttl: set.TTL,
              routingPolicy: routingPolicy(set),
            },
            references: refs({
              dnsZone: ref(arn),
              // An alias to a website only works for the bucket of that name.
              // The importer finds other targets by their host name.
              targets:
                alias && S3_WEBSITE.test(alias)
                  ? [ref(`arn:${partition}:s3:::${domain}`)]
                  : undefined,
            }),
          },
        ];
      });
    },
    2, // The same limit as for zones.
  );
  return found.flat();
}

const S3_ORIGIN = /^(.+)\.s3(?:-website)?[.-](?:[a-z0-9-]+\.)?amazonaws\.com/;

async function cdns({ config, partition }: Session): Promise<Found[]> {
  const client = new CloudFrontClient(config(globalRegion(partition)));
  const distributions = await all(
    paginateListDistributions({ client }, {}),
    page => page.DistributionList?.Items,
  );
  return distributions.map(d => {
    const aliases = [...(d.Aliases?.Items ?? [])].sort();
    return {
      type: 'cdn',
      externalId: d.ARN!,
      name: aliases[0] ?? d.Id!,
      spec: { domains: [...aliases, d.DomainName!] },
      references: refs({
        origins: d.Origins?.Items?.map(origin => {
          const bucket = S3_ORIGIN.exec(origin.DomainName ?? '')?.[1];
          return ref(bucket && `arn:${partition}:s3:::${bucket}`);
        }),
      }),
    };
  });
}

async function identities({ config, partition }: Session): Promise<Found[]> {
  const client = new IAMClient(config(globalRegion(partition)));
  const roles = await all(
    paginateListRoles({ client }, {}),
    page => page.Roles,
  );
  return (
    roles
      // AWS makes and manages these.
      .filter(r => !/^\/aws-(service-role|reserved)\//.test(r.Path ?? ''))
      .map(r => ({
        type: 'identity',
        externalId: r.Arn!,
        name: r.RoleName!,
        spec: { principal: r.Arn!, principalType: 'role' },
      }))
  );
}

/** What finds each type that isn't in a region, or is listed across them. */
export const GLOBAL_SCANNERS: Partial<
  Record<Found['type'], (session: Session) => Promise<Found[]>>
> = {
  bucket: buckets,
  'dns-zone': dnsZones,
  'dns-record': dnsRecords,
  cdn: cdns,
  identity: identities,
};

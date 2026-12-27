import {
  CloudFrontClient,
  paginateListDistributions,
} from '@aws-sdk/client-cloudfront';
import { IAMClient, paginateListRoles } from '@aws-sdk/client-iam';
import {
  GetHostedZoneCommand,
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

async function dnsZones({ config, partition }: Session): Promise<Found[]> {
  const client = new Route53Client(config(globalRegion(partition)));
  const zones = await all(
    paginateListHostedZones({ client }, {}),
    page => page.HostedZones,
  );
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
        externalId: `arn:${partition}:route53:::hostedzone/${lastSegment(
          zone.Id!,
        )}`,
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
  cdn: cdns,
  identity: identities,
};

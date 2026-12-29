import {
  CLOUD_VENDORS,
  getResourceTerm,
  getVendor,
  VendorDefinition,
} from './vendors';

describe('CLOUD_VENDORS', () => {
  it('registers the known vendors', () => {
    expect(Object.keys(CLOUD_VENDORS).sort()).toEqual([
      'aws',
      'azure',
      'cloudflare',
      'github',
      'google',
    ]);
  });

  it.each(Object.values(CLOUD_VENDORS))(
    '$id has a name, an icon and an account term',
    (vendor: VendorDefinition) => {
      expect(vendor.displayName).toBeTruthy();
      expect(vendor.icon).toBeTruthy();
      expect(vendor.terms.account).toBeTruthy();
    },
  );
});

describe('getVendor', () => {
  it('is case-insensitive', () => {
    expect(getVendor('AWS').id).toBe('aws');
  });

  it('falls back for unknown vendors', () => {
    const vendor = getVendor('hetzner');
    expect(vendor).toMatchObject({ id: 'hetzner', displayName: 'hetzner' });
    expect(vendor.terms).toEqual({});
    expect(vendor.consoleUrl('anything', 'vm')).toBeUndefined();
  });
});

describe('getResourceTerm', () => {
  it('uses vendor terms', () => {
    expect(getResourceTerm('aws', 'account')).toBe('AWS account');
    expect(getResourceTerm('google', 'account')).toBe('Google project');
    expect(getResourceTerm('azure', 'account')).toBe('Azure subscription');
  });

  it('calls Cloud Run services container services', () => {
    expect(getResourceTerm('google', 'container-service')).toBe(
      'Cloud Run service',
    );
    expect(getResourceTerm('google', 'function')).toBe('Cloud Run function');
  });

  it('tells ECS and EKS clusters apart by their ARN', () => {
    const arn = (service: string) =>
      `arn:aws:${service}:us-east-1:123456789012:cluster/prod`;
    expect(getResourceTerm('aws', 'cluster', arn('ecs'))).toBe('ECS cluster');
    expect(getResourceTerm('aws', 'cluster', arn('eks'))).toBe('EKS cluster');
    expect(getResourceTerm('aws', 'cluster', 'prod')).toBe('EKS cluster');
    expect(getResourceTerm('aws', 'cluster')).toBe('EKS cluster');
    // Only the cluster itself, not what else ECS has.
    expect(getResourceTerm('aws', 'container-service', arn('ecs'))).toBe(
      'ECS service',
    );
    expect(getResourceTerm('google', 'cluster', arn('ecs'))).toBe(
      'GKE cluster',
    );
  });

  it('falls back to the type name', () => {
    expect(getResourceTerm(undefined, 'dns-zone')).toBe('dns-zone');
    expect(getResourceTerm('unknown', 'vm')).toBe('vm');
    expect(getResourceTerm('github', 'vm')).toBe('vm');
  });
});

describe('aws consoleUrl', () => {
  const { consoleUrl } = CLOUD_VENDORS.aws;

  it('links S3 buckets to the S3 console', () => {
    expect(consoleUrl('arn:aws:s3:::my-bucket', 'bucket')).toBe(
      'https://s3.console.aws.amazon.com/s3/buckets/my-bucket',
    );
  });

  it('links other ARNs through go/view in their region', () => {
    expect(
      consoleUrl('arn:aws:rds:us-east-1:123456789012:db:orders', 'database'),
    ).toBe(
      'https://us-east-1.console.aws.amazon.com/go/view?arn=arn%3Aaws%3Ards%3Aus-east-1%3A123456789012%3Adb%3Aorders',
    );
  });

  it('omits the region for global services', () => {
    expect(consoleUrl('arn:aws:iam::123456789012:role/x', 'identity')).toMatch(
      /^https:\/\/console\.aws\.amazon\.com\/go\/view\?arn=/,
    );
  });

  it('links DNS records to the records of their zone', () => {
    expect(
      consoleUrl(
        'arn:aws:route53:::hostedzone/Z1/recordset/www.example.com/A',
        'dns-record',
      ),
    ).toBe(
      'https://console.aws.amazon.com/route53/v2/hostedzones#ListRecordSets/Z1',
    );
  });

  it('returns undefined for values that are not ARNs', () => {
    expect(consoleUrl('123456789012', 'account')).toBeUndefined();
  });
});

describe('google consoleUrl', () => {
  const { consoleUrl } = CLOUD_VENDORS.google;

  it('links folders and organizations', () => {
    expect(consoleUrl('folders/123', 'account')).toBe(
      'https://console.cloud.google.com/welcome?folder=123',
    );
    expect(consoleUrl('organizations/456', 'account')).toBe(
      'https://console.cloud.google.com/welcome?organizationId=456',
    );
  });

  it('links projects and buckets', () => {
    expect(consoleUrl('my-proj', 'account')).toBe(
      'https://console.cloud.google.com/home/dashboard?project=my-proj',
    );
    expect(consoleUrl('my-bucket', 'bucket')).toBe(
      'https://console.cloud.google.com/storage/browser/my-bucket',
    );
  });

  it('returns undefined for other types', () => {
    expect(consoleUrl('x', 'vm')).toBeUndefined();
  });
});

describe('azure consoleUrl', () => {
  const { consoleUrl } = CLOUD_VENDORS.azure;

  it('links resource ids to the portal', () => {
    expect(
      consoleUrl(
        '/subscriptions/s/resourceGroups/rg/providers/Microsoft.Network/virtualNetworks/v',
        'network',
      ),
    ).toBe(
      'https://portal.azure.com/#@/resource/subscriptions/s/resourceGroups/rg/providers/Microsoft.Network/virtualNetworks/v',
    );
  });

  it('returns undefined for other values', () => {
    expect(consoleUrl('not-an-id', 'network')).toBeUndefined();
  });
});

describe('cloudflare consoleUrl', () => {
  const { consoleUrl } = CLOUD_VENDORS.cloudflare;

  it('links accounts', () => {
    expect(consoleUrl('abc123', 'account')).toBe(
      'https://dash.cloudflare.com/abc123',
    );
  });

  it('returns undefined for other types', () => {
    expect(consoleUrl('abc123', 'bucket')).toBeUndefined();
  });
});

describe('github consoleUrl', () => {
  const { consoleUrl } = CLOUD_VENDORS.github;

  it('links organizations', () => {
    expect(consoleUrl('my-org', 'account')).toBe('https://github.com/my-org');
  });

  it('returns undefined for other types', () => {
    expect(consoleUrl('my-org', 'registry')).toBeUndefined();
  });
});

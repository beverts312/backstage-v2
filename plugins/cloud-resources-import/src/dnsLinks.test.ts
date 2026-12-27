import { linkDnsRecords } from './dnsLinks';
import { indexRepo } from './repo';
import { DiscoveredResource } from './types';

const record = (
  recordType: string,
  values: string[],
  references?: DiscoveredResource['references'],
): DiscoveredResource => ({
  vendor: 'cloudflare',
  type: 'dns-record',
  externalId: 'z1/dns/www.example.com/CNAME',
  name: 'www.example.com CNAME',
  spec: { recordType, values },
  references,
});

const resource = (
  type: DiscoveredResource['type'],
  externalId: string,
  spec: Record<string, unknown>,
): DiscoveredResource => ({
  vendor: 'aws',
  type,
  externalId,
  name: externalId,
  spec,
});

const targets = (
  r: DiscoveredResource,
  others: DiscoveredResource[] = [],
  files: string[] = [],
) =>
  linkDnsRecords(
    [r, ...others],
    indexRepo(
      files.map((content, i) => ({ path: `${i}.yaml`, content })),
      'x',
    ).byKey.values(),
  )[0].references?.targets;

const lb = resource('load-balancer', 'lb', {
  dnsName: 'Web-1.us-east-1.elb.amazonaws.com',
});

describe('linkDnsRecords', () => {
  it.each([
    ['a dnsName', lb, 'dualstack.web-1.us-east-1.elb.amazonaws.com.'],
    [
      'one of the domains',
      resource('cdn', 'cdn', { domains: ['a.com', 'd1.cloudfront.net'] }),
      'd1.cloudfront.net',
    ],
    [
      'the host of an endpoint',
      resource('database', 'db', { endpoint: 'db.example.net:5432' }),
      'db.example.net',
    ],
    [
      'the host of a URL',
      resource('api-gateway', 'api', { endpoint: 'https://api.aws.com/v1' }),
      'api.aws.com',
    ],
  ])('links a record to %s', (_, other, value) => {
    expect(targets(record('CNAME', [value]), [other])).toEqual([
      { vendor: 'aws', externalId: other.externalId },
    ]);
  });

  it('keeps the targets a provider set', () => {
    const own = { externalId: 'bucket' };
    expect(
      targets(
        record('A', ['web-1.us-east-1.elb.amazonaws.com'], {
          targets: [own],
        }),
        [lb],
      ),
    ).toEqual([own, { vendor: 'aws', externalId: 'lb' }]);
  });

  it('links to entities in the repo, unless the run found them', () => {
    const file = `kind: Resource
metadata: { name: web }
spec: { type: load-balancer, vendor: aws, externalId: lb, dnsName: old.example.net }
`;
    const old = record('CNAME', ['old.example.net']);
    expect(targets(old, [], [file])).toEqual([
      { vendor: 'aws', externalId: 'lb' },
    ]);
    expect(targets(old, [lb], [file])).toBeUndefined();
  });

  it('leaves out IP addresses, ambiguous names, certificates and other record types', () => {
    const host = 'web.example.net';
    const one = resource('cluster', 'one', { endpoint: host });
    const two = resource('cluster', 'two', { endpoint: host });
    const ip = resource('cluster', 'ip', { endpoint: '10.0.0.1' });
    const cert = resource('certificate', 'cert', { domains: [host] });
    expect(targets(record('CNAME', [host]), [one, two])).toBeUndefined();
    expect(targets(record('CNAME', [host]), [cert])).toBeUndefined();
    expect(targets(record('A', ['10.0.0.1']), [ip])).toBeUndefined();
    expect(targets(record('TXT', [host]), [one])).toBeUndefined();
  });
});

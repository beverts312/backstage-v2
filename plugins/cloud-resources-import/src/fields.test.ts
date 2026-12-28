import {
  FirewallRule,
  imageRepository,
  normalizeFirewallRules,
} from './fields';

describe('normalizeFirewallRules', () => {
  const https: FirewallRule = {
    direction: 'ingress',
    protocol: 'TCP',
    ports: '443',
    cidrBlocks: ['10.1.0.0/16', '10.0.0.0/16', '10.1.0.0/16'],
  };
  const dns: FirewallRule = {
    direction: 'egress',
    protocol: 'udp',
    ports: '53',
    cidrBlocks: [],
    description: ' ',
  };

  it('gives the same result whatever the order', () => {
    const expected = [
      { direction: 'egress', protocol: 'udp', ports: '53' },
      {
        direction: 'ingress',
        protocol: 'tcp',
        ports: '443',
        cidrBlocks: ['10.0.0.0/16', '10.1.0.0/16'],
      },
    ];
    expect(normalizeFirewallRules([https, dns, https])).toEqual(expected);
    expect(normalizeFirewallRules([dns, https])).toEqual(expected);
  });

  it('is undefined without rules', () => {
    expect(normalizeFirewallRules([])).toBeUndefined();
  });
});

it.each([
  ['ghcr.io/example/api:1.2', 'ghcr.io/example/api'],
  ['localhost:5000/api@sha256:abc', 'localhost:5000/api'],
  ['', undefined],
])('shortens the image %s', (image, expected) => {
  expect(imageRepository(image)).toBe(expected);
});

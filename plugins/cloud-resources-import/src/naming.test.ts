import {
  MAX_NAME_LENGTH,
  allocateEntityNames,
  baseEntityName,
  resourceKey,
  slugify,
} from './naming';
import { DiscoveredResource } from './types';

const resource = (
  overrides: Partial<DiscoveredResource> = {},
): DiscoveredResource => ({
  vendor: 'aws',
  type: 'bucket',
  externalId: 'arn:aws:s3:::orders',
  name: 'orders',
  accountAlias: 'prod',
  ...overrides,
});

const VALID_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe('slugify', () => {
  it('lower-cases and replaces anything else with single dashes', () => {
    expect(slugify('Orders_DB.prod  (EU)')).toBe('orders-db-prod-eu');
    expect(slugify('--a--b--')).toBe('a-b');
    expect(slugify('Café')).toBe('cafe');
    expect(slugify('***')).toBe('');
  });
});

describe('baseEntityName', () => {
  it('prefixes resources with the account alias', () => {
    expect(baseEntityName(resource())).toBe('prod-orders');
  });

  it('prefixes accounts with the vendor', () => {
    expect(
      baseEntityName(
        resource({ type: 'account', name: 'Prod', accountAlias: undefined }),
      ),
    ).toBe('aws-prod');
  });

  it('cuts long names and adds a stable hash', () => {
    const long = resource({ name: 'x'.repeat(100) });
    const name = baseEntityName(long);
    expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
    expect(name).toMatch(VALID_NAME);
    expect(name).toMatch(/-[0-9a-f]{6}$/);
    expect(baseEntityName({ ...long })).toBe(name);
    expect(baseEntityName({ ...long, externalId: 'other' })).not.toBe(name);
  });

  it('falls back to the vendor and a hash when nothing is left', () => {
    expect(
      baseEntityName(resource({ name: '***', accountAlias: undefined })),
    ).toMatch(/^aws-[0-9a-f]{6}$/);
  });
});

describe('allocateEntityNames', () => {
  it('keeps names that are already in the repo', () => {
    const r = resource();
    const existing = new Map([[resourceKey('aws', r.externalId), 'my-name']]);
    expect(
      allocateEntityNames([r], existing).get(resourceKey('aws', r.externalId)),
    ).toBe('my-name');
  });

  it('adds the type, then a hash, when a name is taken, whatever the order', () => {
    const a = resource({ externalId: 'arn:a' });
    const b = resource({ externalId: 'arn:b', type: 'queue' });
    const c = resource({ externalId: 'arn:c', type: 'queue' });
    const forward = allocateEntityNames([a, b, c]);
    const backward = allocateEntityNames([c, b, a]);
    expect(forward).toEqual(backward);
    expect(forward.get('aws:arn:a')).toBe('prod-orders');
    expect(forward.get('aws:arn:b')).toBe('prod-orders-queue');
    expect(forward.get('aws:arn:c')).toMatch(/^prod-orders-queue-[0-9a-f]{6}$/);
  });

  it('does not reuse a name an existing file holds', () => {
    const existing = new Map([['aws:arn:old', 'prod-orders']]);
    const names = allocateEntityNames(
      [resource({ externalId: 'arn:new' })],
      existing,
    );
    expect(names.get('aws:arn:new')).not.toBe('prod-orders');
    expect(names.get('aws:arn:old')).toBe('prod-orders');
  });

  it('gives every resource a unique, valid name', () => {
    const resources = Array.from({ length: 50 }, (_, i) =>
      resource({
        externalId: `arn:${i}`,
        name: i % 2 ? 'orders' : 'x'.repeat(80),
      }),
    );
    const names = [...allocateEntityNames(resources).values()];
    expect(new Set(names).size).toBe(50);
    for (const name of names) {
      expect(name).toMatch(VALID_NAME);
      expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
    }
  });

  it('keys by vendor in lower case', () => {
    expect(resourceKey('AWS', 'arn:x')).toBe('aws:arn:x');
  });
});

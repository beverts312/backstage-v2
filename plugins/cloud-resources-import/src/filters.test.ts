import { parseImportConfig } from './config';
import { isExcluded, ownedFieldDefaults } from './filters';
import { DiscoveredResource } from './types';

const bucket: DiscoveredResource = {
  vendor: 'aws',
  type: 'bucket',
  externalId: 'arn:aws:s3:::orders-logs',
  name: 'orders-logs',
  tags: { team: 'orders', env: 'prod', 'backstage-import': 'false' },
};

describe('isExcluded', () => {
  it('matches when every field of a rule matches', () => {
    expect(isExcluded(bucket, [{ type: 'bucket', name: '*-logs' }])).toBe(true);
    expect(isExcluded(bucket, [{ type: 'database', name: '*-logs' }])).toBe(
      false,
    );
  });

  it('matches tags, with globs on values', () => {
    expect(
      isExcluded(bucket, [{ tags: { 'backstage-import': 'false' } }]),
    ).toBe(true);
    expect(isExcluded(bucket, [{ tags: { team: '*' } }])).toBe(true);
    expect(isExcluded(bucket, [{ tags: { owner: '*' } }])).toBe(false);
    expect(
      isExcluded({ ...bucket, tags: undefined }, [{ tags: { team: '*' } }]),
    ).toBe(false);
  });

  it('matches vendor ids, escaping regex characters', () => {
    expect(isExcluded(bucket, [{ externalId: 'arn:aws:s3:::orders-*' }])).toBe(
      true,
    );
    expect(isExcluded(bucket, [{ name: 'orders.logs' }])).toBe(false);
    expect(isExcluded(bucket, [{ name: 'orders?logs' }])).toBe(true);
  });

  it('matches when any rule matches', () => {
    expect(
      isExcluded(bucket, [{ type: 'queue' }, { name: 'ORDERS-LOGS' }]),
    ).toBe(true);
    expect(isExcluded(bucket, [])).toBe(false);
  });
});

describe('ownedFieldDefaults', () => {
  const config = parseImportConfig({
    name: 'test',
    repo: { owner: 'o', name: 'r' },
    defaults: { owner: 'group:default/platform', lifecycle: 'production' },
    mapping: {
      owner: { tag: 'team', prefix: 'group:default/' },
      environment: { tag: 'env', values: { prod: 'production' } },
      system: { tag: 'system' },
    },
    sources: [{ vendor: 'aws' }],
  });

  it('maps tags, with value replacement and prefixes', () => {
    expect(ownedFieldDefaults(bucket, config)).toEqual({
      owner: 'group:default/orders',
      environment: 'production',
      lifecycle: 'production',
    });
  });

  it('falls back to the defaults', () => {
    expect(
      ownedFieldDefaults({ ...bucket, tags: { team: ' ' } }, config),
    ).toEqual({
      owner: 'group:default/platform',
      lifecycle: 'production',
    });
  });
});

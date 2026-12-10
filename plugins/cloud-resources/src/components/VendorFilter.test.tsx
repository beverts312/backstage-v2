import { Entity } from '@backstage/catalog-model';
import { VendorFilter } from './VendorFilter';

const entity = (vendor?: unknown): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'x' },
  spec: {
    type: 'bucket',
    ...(vendor !== undefined && { vendor }),
  } as Entity['spec'],
});

describe('VendorFilter', () => {
  it('queries the catalog by spec.vendor', () => {
    expect(new VendorFilter(['aws', 'google']).getCatalogQuery()).toEqual({
      'spec.vendor': { $in: ['aws', 'google'] },
    });
  });

  it('does not constrain the query without values', () => {
    expect(new VendorFilter([]).getCatalogQuery()).toBeUndefined();
  });

  it('matches entities with one of the vendors', () => {
    const filter = new VendorFilter(['aws']);
    expect(filter.filterEntity(entity('aws'))).toBe(true);
    expect(filter.filterEntity(entity('google'))).toBe(false);
    expect(filter.filterEntity(entity())).toBe(false);
    expect(filter.filterEntity(entity(42))).toBe(false);
  });

  it('serialises to the URL query', () => {
    expect(new VendorFilter(['aws', 'azure']).toQueryValue()).toEqual([
      'aws',
      'azure',
    ]);
  });
});

import { cloudResourcesPlugin } from './plugin';

describe('cloudResourcesPlugin', () => {
  it('has the cloud-resources plugin id', () => {
    expect(cloudResourcesPlugin.pluginId).toBe('cloud-resources');
  });

  it.each([
    'entity-content:cloud-resources/account',
    'entity-content:cloud-resources/topology',
    'entity-content:cloud-resources/diagram',
    'catalog-filter:cloud-resources/vendor',
  ] as const)('provides %s', id => {
    expect(() => cloudResourcesPlugin.getExtension(id)).not.toThrow();
  });

  it.each([
    'overview',
    'details',
    'related-resources',
    'access',
    'neighborhood',
  ] as const)('provides the %s entity card', name => {
    expect(() =>
      cloudResourcesPlugin.getExtension(`entity-card:cloud-resources/${name}`),
    ).not.toThrow();
  });
});

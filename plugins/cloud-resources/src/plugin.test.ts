import { cloudResourcesPlugin } from './plugin';

describe('cloudResourcesPlugin', () => {
  it('has the cloud-resources plugin id', () => {
    expect(cloudResourcesPlugin.pluginId).toBe('cloud-resources');
  });

  it.each(['overview', 'details', 'related-resources'] as const)(
    'provides the %s entity card',
    name => {
      expect(() =>
        cloudResourcesPlugin.getExtension(
          `entity-card:cloud-resources/${name}`,
        ),
      ).not.toThrow();
    },
  );
});

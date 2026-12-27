import { goveePlugin } from './plugin';

describe('goveePlugin', () => {
  it('has the govee plugin id, and its extensions', () => {
    expect(goveePlugin.pluginId).toBe('govee');
    expect(() => goveePlugin.getExtension('api:govee')).not.toThrow();
    expect(() => goveePlugin.getExtension('page:govee')).not.toThrow();
    expect(() =>
      goveePlugin.getExtension('lights-section:govee'),
    ).not.toThrow();
    expect(() =>
      goveePlugin.getExtension('entity-card:govee/controls'),
    ).not.toThrow();
  });
});

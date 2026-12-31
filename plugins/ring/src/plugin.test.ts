import { ringPlugin } from './plugin';

describe('ringPlugin', () => {
  it('has the ring plugin id, and its extensions', () => {
    expect(ringPlugin.pluginId).toBe('ring');
    expect(() => ringPlugin.getExtension('api:ring')).not.toThrow();
    expect(() => ringPlugin.getExtension('page:ring')).not.toThrow();
    expect(() =>
      ringPlugin.getExtension('entity-content:ring/events'),
    ).not.toThrow();
    expect(ringPlugin.routes.root).toBeDefined();
  });
});

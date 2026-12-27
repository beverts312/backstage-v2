import { huePlugin } from './plugin';

describe('huePlugin', () => {
  it('has the hue plugin id, and its extensions', () => {
    expect(huePlugin.pluginId).toBe('hue');
    expect(() => huePlugin.getExtension('api:hue')).not.toThrow();
    expect(() => huePlugin.getExtension('page:hue')).not.toThrow();
    expect(() => huePlugin.getExtension('lights-section:hue')).not.toThrow();
    expect(() =>
      huePlugin.getExtension('entity-card:hue/controls'),
    ).not.toThrow();
  });
});

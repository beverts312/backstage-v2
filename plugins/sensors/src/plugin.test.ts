import { sensorsPlugin } from './plugin';

describe('sensorsPlugin', () => {
  it('has the sensors plugin id, and its extensions', () => {
    expect(sensorsPlugin.pluginId).toBe('sensors');
    expect(() => sensorsPlugin.getExtension('api:sensors')).not.toThrow();
    expect(() =>
      sensorsPlugin.getExtension('entity-card:sensors/readings'),
    ).not.toThrow();
  });
});

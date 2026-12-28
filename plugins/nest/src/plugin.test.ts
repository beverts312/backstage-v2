import { nestPlugin } from './plugin';

describe('nestPlugin', () => {
  it('has the nest plugin id, and its extensions', () => {
    expect(nestPlugin.pluginId).toBe('nest');
    expect(() => nestPlugin.getExtension('api:nest')).not.toThrow();
    expect(() =>
      nestPlugin.getExtension('entity-card:nest/controls'),
    ).not.toThrow();
  });
});

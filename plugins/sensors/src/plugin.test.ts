import { sensorsPlugin } from './plugin';

describe('sensorsPlugin', () => {
  it('has the sensors plugin id, and its extensions', () => {
    expect(sensorsPlugin.pluginId).toBe('sensors');
    expect(() => sensorsPlugin.getExtension('api:sensors')).not.toThrow();
    expect(() =>
      sensorsPlugin.getExtension('entity-card:sensors/readings'),
    ).not.toThrow();
    for (const measure of ['temperature', 'humidity', 'light', 'motion']) {
      expect(() =>
        sensorsPlugin.getExtension(`plan-layer:sensors/${measure}` as any),
      ).not.toThrow();
    }
    // Not yet on floor plans.
    for (const measure of ['contact', 'leak']) {
      expect(() =>
        sensorsPlugin.getExtension(`plan-layer:sensors/${measure}` as any),
      ).toThrow();
    }
    expect(() =>
      sensorsPlugin.getExtension('room-section:sensors/readings'),
    ).not.toThrow();
  });
});

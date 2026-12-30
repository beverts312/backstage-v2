import { kasaPlugin } from './plugin';

it('has the kasa plugin id, and its extensions', () => {
  expect(kasaPlugin.pluginId).toBe('kasa');
  expect(() => kasaPlugin.getExtension('api:kasa')).not.toThrow();
  expect(() => kasaPlugin.getExtension('page:kasa')).not.toThrow();
  expect(() => kasaPlugin.getExtension('lights-section:kasa')).not.toThrow();
  expect(() =>
    kasaPlugin.getExtension('plan-layer:kasa/devices'),
  ).not.toThrow();
  expect(kasaPlugin.routes.root).toBeDefined();
  expect(() =>
    kasaPlugin.getExtension('entity-card:kasa/controls'),
  ).not.toThrow();
});

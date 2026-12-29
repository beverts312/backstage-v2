import { kasaPlugin } from './plugin';

it('has the kasa plugin id, and its extensions', () => {
  expect(kasaPlugin.pluginId).toBe('kasa');
  expect(() => kasaPlugin.getExtension('api:kasa')).not.toThrow();
  expect(() =>
    kasaPlugin.getExtension('entity-card:kasa/controls'),
  ).not.toThrow();
});

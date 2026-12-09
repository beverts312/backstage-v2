import { cloudResourcesPlugin } from './plugin';

describe('cloudResourcesPlugin', () => {
  it('has the cloud-resources plugin id', () => {
    expect(cloudResourcesPlugin.pluginId).toBe('cloud-resources');
  });
});

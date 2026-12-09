import { CLOUD_RESOURCES_PLUGIN_ID } from './constants';

describe('constants', () => {
  it('exports the plugin id', () => {
    expect(CLOUD_RESOURCES_PLUGIN_ID).toBe('cloud-resources');
  });
});

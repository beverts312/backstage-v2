import { rssPlugin } from './plugin';

describe('rssPlugin', () => {
  it('has the rss plugin id', () => {
    expect(rssPlugin.pluginId).toBe('rss');
  });
});

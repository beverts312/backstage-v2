import { pagesPlugin } from './plugin';

describe('pagesPlugin', () => {
  it('has the pages plugin id', () => {
    expect(pagesPlugin.pluginId).toBe('pages');
  });
});

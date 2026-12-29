import { mediaPlugin } from './plugin';

describe('mediaPlugin', () => {
  it('has a page', () => {
    expect(() => mediaPlugin.getExtension('page:media')).not.toThrow();
  });

  it('has a card for each part', () => {
    expect(mediaPlugin.pluginId).toBe('media');
    for (const name of [
      'player',
      'files',
      'details',
      'metadata',
      'workflows',
    ] as const) {
      expect(() =>
        mediaPlugin.getExtension(`entity-card:media/${name}`),
      ).not.toThrow();
    }
  });
});

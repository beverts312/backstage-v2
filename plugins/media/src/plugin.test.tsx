import { mediaPlugin } from './plugin';

describe('mediaPlugin', () => {
  it('has a card for each part', () => {
    expect(mediaPlugin.pluginId).toBe('media');
    for (const name of ['player', 'files', 'details'] as const) {
      expect(() =>
        mediaPlugin.getExtension(`entity-card:media/${name}`),
      ).not.toThrow();
    }
  });
});

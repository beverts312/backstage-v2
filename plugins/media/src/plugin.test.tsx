import { mediaPlugin } from './plugin';

describe('mediaPlugin', () => {
  it('has a page', () => {
    expect(() => mediaPlugin.getExtension('page:media')).not.toThrow();
  });

  it('has a tab for each part of the page', () => {
    for (const name of [
      'assets',
      'storage',
      'scans',
      'workflow-runs',
    ] as const) {
      expect(() =>
        mediaPlugin.getExtension(`sub-page:media/${name}`),
      ).not.toThrow();
    }
  });

  it('has a tab for the page of an asset', () => {
    expect(() =>
      mediaPlugin.getExtension('entity-content:media/workflow-history'),
    ).not.toThrow();
  });

  it('has a card for each part', () => {
    expect(mediaPlugin.pluginId).toBe('media');
    for (const name of [
      'player',
      'files',
      'details',
      'metadata',
      'workflows',
      'related',
    ] as const) {
      expect(() =>
        mediaPlugin.getExtension(`entity-card:media/${name}`),
      ).not.toThrow();
    }
  });
});

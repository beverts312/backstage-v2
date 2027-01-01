import { createExtensionTester } from '@backstage/frontend-test-utils';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { mediaPlugin, metadataCard } from './plugin';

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

  it.each([
    [{}, false],
    [{ metadata: { camera: 'x' } }, true],
    [{ location: { latitude: 0, longitude: 0 } }, true],
  ])('has the metadata card for an asset with %j: %s', (spec, isShown) => {
    const filter = createExtensionTester(metadataCard).get(
      EntityCardBlueprint.dataRefs.filterFunction,
    );
    expect(
      filter?.({
        apiVersion: 'media.beverts312.io/v1alpha1',
        kind: 'MediaAsset',
        metadata: { name: 'beach' },
        spec,
      }),
    ).toBe(isShown);
  });
});

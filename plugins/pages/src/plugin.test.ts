import { coreExtensionData } from '@backstage/frontend-plugin-api';
import { createExtensionTester } from '@backstage/frontend-test-utils';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { entityPagesContent, pagesPlugin } from './plugin';

describe('pagesPlugin', () => {
  it('has the pages plugin id', () => {
    expect(pagesPlugin.pluginId).toBe('pages');
  });

  it('adds a Pages tab to entity pages', () => {
    const tester = createExtensionTester(entityPagesContent);
    expect(tester.get(coreExtensionData.routePath)).toBe('/pages');
    expect(tester.get(EntityContentBlueprint.dataRefs.title)).toBe('Pages');
    expect(
      pagesPlugin.getExtension('entity-content:pages/pages'),
    ).toBeDefined();
  });
});

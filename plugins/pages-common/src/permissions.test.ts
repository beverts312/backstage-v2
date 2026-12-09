import { isResourcePermission } from '@backstage/plugin-permission-common';
import { PAGES_PAGE_RESOURCE_TYPE } from './constants';
import { pagesPageCreatePermission, pagesPermissions } from './permissions';

describe('permissions', () => {
  it('defines the expected permission names', () => {
    expect(pagesPermissions.map(p => p.name)).toEqual([
      'pages.page.create',
      'pages.page.read',
      'pages.page.update',
      'pages.page.publish',
      'pages.page.delete',
      'pages.page.manageAccess',
    ]);
  });

  it('makes create a basic permission', () => {
    expect(isResourcePermission(pagesPageCreatePermission)).toBe(false);
  });

  it('makes all other permissions page resource permissions', () => {
    for (const permission of pagesPermissions.slice(1)) {
      expect(isResourcePermission(permission, PAGES_PAGE_RESOURCE_TYPE)).toBe(
        true,
      );
    }
  });
});

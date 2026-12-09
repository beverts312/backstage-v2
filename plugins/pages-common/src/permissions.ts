import { createPermission } from '@backstage/plugin-permission-common';
import { PAGES_PAGE_RESOURCE_TYPE } from './constants';

/**
 * Permission to create pages.
 *
 * @public
 */
export const pagesPageCreatePermission = createPermission({
  name: 'pages.page.create',
  attributes: { action: 'create' },
});

/**
 * Permission to read a page.
 *
 * @public
 */
export const pagesPageReadPermission = createPermission({
  name: 'pages.page.read',
  attributes: { action: 'read' },
  resourceType: PAGES_PAGE_RESOURCE_TYPE,
});

/**
 * Permission to edit a page's content and metadata.
 *
 * @public
 */
export const pagesPageUpdatePermission = createPermission({
  name: 'pages.page.update',
  attributes: { action: 'update' },
  resourceType: PAGES_PAGE_RESOURCE_TYPE,
});

/**
 * Permission to publish or unpublish a page.
 *
 * @public
 */
export const pagesPagePublishPermission = createPermission({
  name: 'pages.page.publish',
  attributes: { action: 'update' },
  resourceType: PAGES_PAGE_RESOURCE_TYPE,
});

/**
 * Permission to delete a page.
 *
 * @public
 */
export const pagesPageDeletePermission = createPermission({
  name: 'pages.page.delete',
  attributes: { action: 'delete' },
  resourceType: PAGES_PAGE_RESOURCE_TYPE,
});

/**
 * Permission to change who can access a page.
 *
 * @public
 */
export const pagesPageManageAccessPermission = createPermission({
  name: 'pages.page.manageAccess',
  attributes: { action: 'update' },
  resourceType: PAGES_PAGE_RESOURCE_TYPE,
});

/**
 * All permissions defined by the pages plugin.
 *
 * @public
 */
export const pagesPermissions = [
  pagesPageCreatePermission,
  pagesPageReadPermission,
  pagesPageUpdatePermission,
  pagesPagePublishPermission,
  pagesPageDeletePermission,
  pagesPageManageAccessPermission,
];

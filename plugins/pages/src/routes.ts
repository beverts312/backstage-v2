import {
  createRouteRef,
  createSubRouteRef,
} from '@backstage/frontend-plugin-api';

/** The page tree, at `/pages`. */
export const rootRouteRef = createRouteRef();

/** A page's read view, at `/pages/:pageId`. */
export const pageRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:pageId',
});

/** A page's editor, at `/pages/:pageId/edit`. */
export const editPageRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:pageId/edit',
});

/** A page's revision history, at `/pages/:pageId/history`. */
export const historyRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:pageId/history',
});

/** One revision in a page's history. */
export const revisionRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:pageId/history/:revisionId',
});

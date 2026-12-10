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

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

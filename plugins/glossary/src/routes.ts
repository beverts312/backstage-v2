import {
  createRouteRef,
  createSubRouteRef,
} from '@backstage/frontend-plugin-api';

/** The glossary index, at `/glossary`. */
export const rootRouteRef = createRouteRef();

/** A term's page, at `/glossary/:slug`. */
export const termRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:slug',
});

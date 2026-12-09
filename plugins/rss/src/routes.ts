import { createRouteRef } from '@backstage/frontend-plugin-api';

/**
 * The route to the feeds page. The page reads the selected feed from the
 * `feed` query parameter.
 */
export const rootRouteRef = createRouteRef();

import {
  createRouteRef,
  createSubRouteRef,
} from '@backstage/frontend-plugin-api';

/** The glossary index, at `/glossary`. */
export const rootRouteRef = createRouteRef();

/** The form for a new term or a proposed one, at `/glossary/new`. */
export const newTermRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/new',
});

/** A change request, at `/glossary/change-requests/:id`. */
export const changeRequestRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/change-requests/:id',
});

/** A term's page, at `/glossary/:slug`. */
export const termRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:slug',
});

/** The form for editing a term or suggesting an edit, at `/glossary/:slug/edit`. */
export const editTermRouteRef = createSubRouteRef({
  parent: rootRouteRef,
  path: '/:slug/edit',
});

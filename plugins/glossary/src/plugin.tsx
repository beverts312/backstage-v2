import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { GLOSSARY_PLUGIN_ID } from '@beverts312/backstage-plugin-glossary-common';
import { RiBookOpenLine } from '@remixicon/react';
import { GlossaryClient, glossaryApiRef } from './api';
import {
  changeRequestRouteRef,
  editTermRouteRef,
  importRouteRef,
  newTermRouteRef,
  reviewsRouteRef,
  rootRouteRef,
  termRouteRef,
} from './routes';
import {
  glossarySearchResultListItem,
  glossarySearchResultType,
} from './search';

/**
 * The glossary API, backed by the glossary backend.
 */
export const glossaryApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: glossaryApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new GlossaryClient({ discoveryApi, fetchApi }),
    }),
});

/**
 * The glossary: the A–Z index at `/glossary`, and each term's page at
 * `/glossary/:slug`. Also shown as a sidebar item.
 */
export const glossaryPage = PageBlueprint.make({
  params: {
    path: '/glossary',
    title: 'Glossary',
    icon: <RiBookOpenLine size={20} />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/GlossaryPage').then(m => <m.GlossaryPage />),
  },
});

/**
 * Frontend plugin for browsing and managing glossary terms.
 *
 * @public
 */
export const glossaryPlugin = createFrontendPlugin({
  pluginId: GLOSSARY_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [
    glossaryApi,
    glossaryPage,
    glossarySearchResultListItem,
    glossarySearchResultType,
  ],
  routes: {
    root: rootRouteRef,
    term: termRouteRef,
    newTerm: newTermRouteRef,
    importTerms: importRouteRef,
    editTerm: editTermRouteRef,
    changeRequest: changeRequestRouteRef,
    reviews: reviewsRouteRef,
  },
});

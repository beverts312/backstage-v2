import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  identityApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { PAGES_PLUGIN_ID } from '@beverts312/backstage-plugin-pages-common';
import { RiFileTextLine } from '@remixicon/react';
import { PagesClient, pagesApiRef } from './api';
import {
  editPageRouteRef,
  historyRouteRef,
  pageRouteRef,
  revisionRouteRef,
  rootRouteRef,
} from './routes';

/**
 * The pages API, backed by the pages backend.
 */
export const pagesApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: pagesApiRef,
      deps: {
        discoveryApi: discoveryApiRef,
        fetchApi: fetchApiRef,
        identityApi: identityApiRef,
      },
      factory: ({ discoveryApi, fetchApi, identityApi }) =>
        new PagesClient({ discoveryApi, fetchApi, identityApi }),
    }),
});

/**
 * The pages: the page tree at `/pages`, and each page's read view at
 * `/pages/:pageId`. Also shown as a sidebar item.
 */
export const pagesPage = PageBlueprint.make({
  params: {
    path: '/pages',
    title: 'Pages',
    icon: <RiFileTextLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/PagesPage').then(m => <m.PagesPage />),
  },
});

/**
 * Frontend plugin for creating and managing content pages.
 *
 * @public
 */
export const pagesPlugin = createFrontendPlugin({
  pluginId: PAGES_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [pagesApi, pagesPage],
  routes: {
    root: rootRouteRef,
    page: pageRouteRef,
    editPage: editPageRouteRef,
    history: historyRouteRef,
    revision: revisionRouteRef,
  },
});

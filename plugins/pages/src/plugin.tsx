import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { PAGES_PLUGIN_ID } from '@beverts312/backstage-plugin-pages-common';
import { RiFileTextLine } from '@remixicon/react';
import { rootRouteRef } from './routes';

/**
 * The root page of the pages plugin, also shown as a sidebar item.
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
  extensions: [pagesPage],
  routes: {
    root: rootRouteRef,
  },
});

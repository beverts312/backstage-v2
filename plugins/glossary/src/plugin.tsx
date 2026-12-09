import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { GLOSSARY_PLUGIN_ID } from '@internal/backstage-plugin-glossary-common';
import { RiBookOpenLine } from '@remixicon/react';
import { rootRouteRef } from './routes';

/**
 * The root page of the glossary plugin, also shown as a sidebar item.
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
  extensions: [glossaryPage],
  routes: {
    root: rootRouteRef,
  },
});

import { createDevApp } from '@backstage/frontend-dev-utils';
import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';

import plugin from '../src';

/** Floor plans of made-up places, which need no backend. */
const examples = createFrontendPlugin({
  pluginId: 'places-examples',
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/',
        title: 'Floor plans',
        loader: () => import('./ExamplesPage').then(m => <m.ExamplesPage />),
      },
    }),
  ],
});

// / has examples of the components. For the entity pages, run `yarn start` in
// packages/dev-backend alongside, and open
// /catalog/default/place/example-house.
createDevApp({ features: [plugin, catalogPlugin, examples] });

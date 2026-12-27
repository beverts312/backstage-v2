import { createDevApp } from '@backstage/frontend-dev-utils';
import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';

// Floor plans of made-up places, at /, without a backend.
createDevApp({
  features: [
    createFrontendPlugin({
      pluginId: 'places-examples',
      extensions: [
        PageBlueprint.make({
          params: {
            path: '/',
            title: 'Floor plans',
            loader: () =>
              import('./ExamplesPage').then(m => <m.ExamplesPage />),
          },
        }),
      ],
    }),
  ],
});

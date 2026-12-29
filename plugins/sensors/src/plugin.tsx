import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { isSensor } from '@beverts312/backstage-plugin-sensors-common';
import { SensorsClient, sensorsApiRef } from './api';

/** The sensors API, backed by the sensors backend. */
export const sensorsApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: sensorsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new SensorsClient({ discoveryApi, fetchApi }),
    }),
});

/** Live readings on the entity page of anything with a sensor. */
export const readingsCard = EntityCardBlueprint.make({
  name: 'readings',
  params: {
    type: 'info',
    filter: isSensor,
    loader: () => import('./components').then(m => <m.SensorReadingsCard />),
  },
});

/**
 * Frontend plugin to see what sensors measure.
 *
 * @public
 */
export const sensorsPlugin = createFrontendPlugin({
  pluginId: 'sensors',
  info: { packageJson: () => import('../package.json') },
  extensions: [sensorsApi, readingsCard],
});

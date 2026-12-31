import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  ItemControlsBlueprint,
  PlanLayerBlueprint,
  RoomSectionBlueprint,
} from '@beverts312/backstage-plugin-places-react';
import {
  isSensor,
  sensorsReadingReadPermission,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorsClient, sensorsApiRef } from './api';
import { LABELS, PLAN_MEASURES } from './labels';
import { isSensorItem } from './planItem';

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

/** A layer on floor plans for each measure that they can show. */
export const planLayers = PLAN_MEASURES.map(measure =>
  PlanLayerBlueprint.make({
    name: measure,
    params: {
      title: LABELS[measure],
      permission: sensorsReadingReadPermission,
      loader: () => import('./layers').then(m => m.layers[measure]),
    },
  }),
);

/** All readings in a room, in the panel beside the floor plan. */
export const roomSection = RoomSectionBlueprint.make({
  name: 'readings',
  params: {
    loader: () => import('./components').then(m => m.RoomReadings),
  },
});

/** All readings of a sensor, when it is selected on a floor plan. */
export const planControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    permission: sensorsReadingReadPermission,
    filter: isSensorItem,
    loader: () => import('./components').then(m => m.SensorItemReadings),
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
  extensions: [
    sensorsApi,
    readingsCard,
    ...planLayers,
    roomSection,
    planControls,
  ],
});

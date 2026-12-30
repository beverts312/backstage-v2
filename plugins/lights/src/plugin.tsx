import {
  coreExtensionData,
  createExtensionInput,
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { DevicesBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { RiHomeGearLine } from '@remixicon/react';
import { rootRouteRef } from './routes';

/** The devices of all plugins that add theirs, to group and filter together. */
export const devicesPage = PageBlueprint.makeWithOverrides({
  inputs: {
    devices: createExtensionInput([
      coreExtensionData.title,
      DevicesBlueprint.dataRefs.reporter,
    ]),
  },
  factory(originalFactory, { inputs }) {
    const brands = inputs.devices.map(brand => ({
      id: brand.node.spec.id,
      title: brand.get(coreExtensionData.title),
      Reporter: brand.get(DevicesBlueprint.dataRefs.reporter),
    }));
    return originalFactory({
      path: '/devices',
      title: 'Devices',
      icon: <RiHomeGearLine size={20} />,
      routeRef: rootRouteRef,
      loader: () =>
        import('./components/DevicesPage').then(m => (
          <m.DevicesPage brands={brands} />
        )),
    });
  },
});

/**
 * Frontend plugin with one page for the lights, plugs, thermostats and other
 * devices of all plugins that add theirs.
 *
 * @public
 */
export const lightsPlugin = createFrontendPlugin({
  pluginId: 'lights',
  info: { packageJson: () => import('../package.json') },
  extensions: [devicesPage],
  routes: { root: rootRouteRef },
});

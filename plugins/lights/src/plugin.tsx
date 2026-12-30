import {
  coreExtensionData,
  createExtensionInput,
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { LightsSectionBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { RiHomeGearLine } from '@remixicon/react';
import { rootRouteRef } from './routes';

/** All devices, in a section for each plugin that adds one. */
export const devicesPage = PageBlueprint.makeWithOverrides({
  inputs: {
    sections: createExtensionInput([
      coreExtensionData.title,
      LightsSectionBlueprint.dataRefs.component,
    ]),
  },
  factory(originalFactory, { inputs }) {
    const sections = inputs.sections.map(section => ({
      id: section.node.spec.id,
      title: section.get(coreExtensionData.title),
      Component: section.get(LightsSectionBlueprint.dataRefs.component),
    }));
    return originalFactory({
      path: '/devices',
      title: 'Devices',
      icon: <RiHomeGearLine size={20} />,
      routeRef: rootRouteRef,
      loader: () =>
        import('./components/DevicesPage').then(m => (
          <m.DevicesPage sections={sections} />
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

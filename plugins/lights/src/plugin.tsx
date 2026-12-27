import {
  coreExtensionData,
  createExtensionInput,
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { LightsSectionBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { RiLightbulbLine } from '@remixicon/react';
import { rootRouteRef } from './routes';

/** All lights, in a section for each plugin that adds one. */
export const lightsPage = PageBlueprint.makeWithOverrides({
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
      path: '/lights',
      title: 'Lights',
      icon: <RiLightbulbLine size={20} />,
      routeRef: rootRouteRef,
      loader: () =>
        import('./components/LightsPage').then(m => (
          <m.LightsPage sections={sections} />
        )),
    });
  },
});

/**
 * Frontend plugin with one page for the lights of all light plugins.
 *
 * @public
 */
export const lightsPlugin = createFrontendPlugin({
  pluginId: 'lights',
  info: { packageJson: () => import('../package.json') },
  extensions: [lightsPage],
  routes: { root: rootRouteRef },
});

import { Entity } from '@backstage/catalog-model';
import {
  ApiBlueprint,
  ApiHolder,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { SECURITY_PLUGIN_ID } from '@beverts312/backstage-plugin-security-common';
import { RiShieldCheckLine } from '@remixicon/react';
import { SecurityClient, securityApiRef } from './api';
import { postureLoaderOf } from './posture';
import {
  entitiesRouteRef,
  exemptionsRouteRef,
  findingsRouteRef,
  frameworkRouteRef,
  frameworksRouteRef,
  policiesRouteRef,
  policyRouteRef,
  rootRouteRef,
  securityContentRouteRef,
  vulnerabilitiesRouteRef,
  vulnerabilityRouteRef,
} from './routes';
import { policySearchResultListItem, policySearchResultType } from './search';

/** The Security API, backed by the Security backend. */
export const securityApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: securityApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new SecurityClient({ discoveryApi, fetchApi }),
    }),
});

/** The overview and lists of the plugin. Also a sidebar item. */
export const securityPage = PageBlueprint.make({
  params: {
    path: '/security',
    title: 'Security',
    icon: <RiShieldCheckLine size={20} />,
    routeRef: rootRouteRef,
    loader: () =>
      import('./components/SecurityPage').then(m => <m.SecurityPage />),
  },
});

/** Only if there is something that this user may see. */
const isVisibleWith = (apis: ApiHolder) => (entity: Entity) => {
  const api = apis.get(securityApiRef);
  return api !== undefined && postureLoaderOf(api).isVisible(entity);
};

/** Whether an entity is compliant, with what fails and its CVEs in numbers. */
export const postureCard = EntityCardBlueprint.makeWithOverrides({
  name: 'posture',
  factory: (originalFactory, { apis }) =>
    originalFactory({
      type: 'info',
      filter: isVisibleWith(apis),
      loader: () => import('./components').then(m => <m.SecurityPostureCard />),
    }),
});

/** The policies, findings, CVEs and exemptions of an entity and its parts. */
export const securityContent = EntityContentBlueprint.makeWithOverrides({
  factory: (originalFactory, { apis }) =>
    originalFactory({
      path: '/security',
      title: 'Security',
      routeRef: securityContentRouteRef,
      filter: isVisibleWith(apis),
      loader: () => import('./components').then(m => <m.SecurityContent />),
    }),
});

/**
 * Frontend plugin that shows on entity pages how applications and
 * infrastructure do on security policies, and which CVEs they have. Its own pages
 * have an overview, all findings, CVEs and entities with filters, the policies,
 * which admins import and edit, the frameworks whose controls these support, and
 * the exemptions, which owners request and admins decide about. It also shows
 * policies in search results.
 *
 * @public
 */
export const securityPlugin = createFrontendPlugin({
  pluginId: SECURITY_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  routes: {
    root: rootRouteRef,
    findings: findingsRouteRef,
    vulnerabilities: vulnerabilitiesRouteRef,
    vulnerability: vulnerabilityRouteRef,
    entities: entitiesRouteRef,
    policies: policiesRouteRef,
    policy: policyRouteRef,
    frameworks: frameworksRouteRef,
    framework: frameworkRouteRef,
    exemptions: exemptionsRouteRef,
    entityContent: securityContentRouteRef,
  },
  extensions: [
    securityApi,
    securityPage,
    postureCard,
    securityContent,
    policySearchResultListItem,
    policySearchResultType,
  ],
});

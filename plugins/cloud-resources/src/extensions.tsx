import {
  CatalogFilterBlueprint,
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';
import {
  hasNeighborhood,
  mayHaveAccess,
  mayUseCloudResources,
} from './filters';
import { diagramRouteRef } from './routes';

/**
 * Overview card for cloud resources: vendor, account, region, environment, ID
 * and a console link. Only shown for `Resource` entities with a cloud resource
 * type, so other resources keep the default entity page.
 */
export const overviewCard = EntityCardBlueprint.make({
  name: 'overview',
  params: {
    type: 'info',
    filter: isCloudResource,
    loader: () => import('./components').then(m => <m.OverviewCard />),
  },
});

/** Card with the fields specific to the resource's type. */
export const detailsCard = EntityCardBlueprint.make({
  name: 'details',
  params: {
    type: 'content',
    filter: isCloudResource,
    loader: () => import('./components').then(m => <m.DetailsCard />),
  },
});

/** Card with what the resource lives in, contains, depends on and is used by. */
export const relatedResourcesCard = EntityCardBlueprint.make({
  name: 'related-resources',
  params: {
    type: 'content',
    filter: isCloudResource,
    loader: () => import('./components').then(m => <m.RelatedResourcesCard />),
  },
});

/**
 * Card with who may act as an identity and what it can access, or which
 * identities can access another resource.
 */
export const accessCard = EntityCardBlueprint.make({
  name: 'access',
  params: {
    type: 'content',
    filter: mayHaveAccess,
    loader: () => import('./components').then(m => <m.AccessCard />),
  },
});

/**
 * Small diagram of what is right next to an entity. Off by default: turn it on
 * under `app.extensions`.
 */
export const neighborhoodCard = EntityCardBlueprint.make({
  name: 'neighborhood',
  disabled: true,
  params: {
    type: 'content',
    filter: hasNeighborhood,
    loader: () =>
      import('./components/neighborhood').then(m => <m.NeighborhoodCard />),
  },
});

/** Resources of an account, grouped by type, on the account's entity page. */
export const accountContent = EntityContentBlueprint.make({
  name: 'account',
  params: {
    path: '/resources',
    title: 'Resources',
    filter: entity => isCloudResource(entity) && entity.spec.type === 'account',
    loader: () => import('./components').then(m => <m.AccountPage />),
  },
});

/** The network layout of a network or account, on its entity page. */
export const topologyContent = EntityContentBlueprint.make({
  name: 'topology',
  params: {
    path: '/topology',
    title: 'Topology',
    filter: entity =>
      isCloudResource(entity) &&
      ['account', 'network'].includes(entity.spec.type),
    loader: () => import('./components/topology').then(m => <m.TopologyPage />),
  },
});

/** How traffic and data go through the resources an entity uses. */
export const diagramContent = EntityContentBlueprint.make({
  name: 'diagram',
  params: {
    path: '/diagram',
    routeRef: diagramRouteRef,
    title: 'Diagram',
    filter: mayUseCloudResources,
    loader: () => import('./components/system').then(m => <m.SystemPage />),
  },
});

/** A vendor filter for the catalog index. */
export const vendorFilter = CatalogFilterBlueprint.make({
  name: 'vendor',
  params: {
    loader: async () => {
      const { VendorPicker } = await import('./components');
      return <VendorPicker />;
    },
  },
});

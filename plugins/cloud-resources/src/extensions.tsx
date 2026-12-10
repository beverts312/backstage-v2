import {
  CatalogFilterBlueprint,
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';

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

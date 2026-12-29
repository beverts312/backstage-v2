import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityContentBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  getBucketLocation,
  STORAGE_PLUGIN_ID,
  storageObjectReadPermission,
} from '@beverts312/backstage-plugin-storage-common';
import { StorageClient, storageApiRef } from './api';

/** The storage API, backed by the storage backend. */
export const storageApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: storageApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new StorageClient(deps),
    }),
});

/** The objects in a bucket, on its entity page. Only for those who may see them. */
export const objectsContent = EntityContentBlueprint.make({
  name: 'objects',
  if: { permissions: { $contains: storageObjectReadPermission.name } },
  params: {
    path: '/objects',
    title: 'Objects',
    filter: entity => getBucketLocation(entity) !== undefined,
    loader: () =>
      import('./components/ObjectsContent').then(m => <m.ObjectsContent />),
  },
});

/**
 * Frontend plugin to browse the S3 and Cloud Storage buckets in the catalog.
 *
 * @public
 */
export const storagePlugin = createFrontendPlugin({
  pluginId: STORAGE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [storageApi, objectsContent],
});

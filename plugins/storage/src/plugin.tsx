import {
  ApiBlueprint,
  createExtensionInput,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  getBucketLocation,
  getFilesystemMounts,
  STORAGE_PLUGIN_ID,
  storageObjectReadPermission,
  storageUsageReadPermission,
} from '@beverts312/backstage-plugin-storage-common';
import {
  folderActionDataRef,
  objectActionDataRef,
} from '@beverts312/backstage-plugin-storage-react';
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

/** The objects in a bucket or mounted file system, on its entity page. Only for those who may see them. */
export const objectsContent = EntityContentBlueprint.makeWithOverrides({
  name: 'objects',
  if: { permissions: { $contains: storageObjectReadPermission.name } },
  inputs: {
    actions: createExtensionInput([objectActionDataRef]),
    folderActions: createExtensionInput([folderActionDataRef]),
  },
  factory: (originalFactory, { inputs }) =>
    originalFactory({
      path: '/objects',
      title: 'Objects',
      filter: entity =>
        getBucketLocation(entity) !== undefined ||
        getFilesystemMounts(entity).length > 0,
      loader: () =>
        import('./components/ObjectsContent').then(m => (
          <m.ObjectsContent
            actions={inputs.actions.map(action =>
              action.get(objectActionDataRef),
            )}
            folderActions={inputs.folderActions.map(action =>
              action.get(folderActionDataRef),
            )}
          />
        )),
    }),
});

/** How large a bucket is and about what that costs, on its entity page. */
export const usageCard = EntityCardBlueprint.make({
  name: 'usage',
  if: { permissions: { $contains: storageUsageReadPermission.name } },
  params: {
    type: 'info',
    filter: entity => getBucketLocation(entity) !== undefined,
    loader: () => import('./components/UsageCard').then(m => <m.UsageCard />),
  },
});

/**
 * Frontend plugin to browse the S3 and Cloud Storage buckets in the catalog, and
 * the file systems that are mounted to the backend.
 *
 * @public
 */
export const storagePlugin = createFrontendPlugin({
  pluginId: STORAGE_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [storageApi, objectsContent, usageCard],
});

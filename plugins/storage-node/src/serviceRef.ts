import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createStorageService } from './createStorageService';
import { StorageService } from './types';

/**
 * The storage service. Backend plugins list it in `deps`.
 *
 * @public
 */
export const storageServiceRef = createServiceRef<StorageService>({
  id: 'storage.service',
  scope: 'root',
  defaultFactory: async service =>
    createServiceFactory({
      service,
      deps: { config: coreServices.rootConfig },
      factory: ({ config }) => createStorageService({ config }),
    }),
});

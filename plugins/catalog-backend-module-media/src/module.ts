import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { mediaPermissions } from '@beverts312/backstage-plugin-media-common';
import { MediaProcessor } from './MediaProcessor';
import { hasMediaRole } from './permissions';

/**
 * Adds the media processor to the catalog, and the permission rule for who has access to
 * an asset.
 *
 * @public
 */
export const catalogModuleMedia = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'media',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({ catalog, permissionsRegistry }) {
        catalog.addProcessor(new MediaProcessor());
        permissionsRegistry.addPermissions(mediaPermissions);
        permissionsRegistry.addPermissionRules([hasMediaRole]);
      },
    });
  },
});

import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  UbiquitiClientImport,
  UbiquitiConnectedClientList,
  UbiquitiDeviceList,
  UbiquitiImportPreview,
  UbiquitiImportResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/**
 * Reads Ubiquiti UniFi sites live, and imports their clients.
 *
 * @public
 */
export interface UbiquitiApi {
  /**
   * The routers, switches and access points of a site, with their status now.
   * Needs `ubiquiti.device.read`.
   */
  listDevices(site: UbiquitiSiteRef): Promise<UbiquitiDeviceList>;

  /**
   * The clients that are connected to a site now, and whether each is in the
   * catalog. Needs `ubiquiti.client.read`.
   */
  listClients(site: UbiquitiSiteRef): Promise<UbiquitiConnectedClientList>;

  /**
   * The files that an import of clients would add to the catalog repo, and
   * what is wrong with it. Needs `ubiquiti.client.import`.
   */
  previewImport(
    site: UbiquitiSiteRef,
    clients: UbiquitiClientImport[],
  ): Promise<UbiquitiImportPreview>;

  /**
   * Opens a pull request that adds the clients to the catalog repo. Needs
   * `ubiquiti.client.import`.
   */
  importClients(
    site: UbiquitiSiteRef,
    clients: UbiquitiClientImport[],
  ): Promise<UbiquitiImportResult>;
}

/**
 * The API reference for {@link UbiquitiApi}.
 *
 * @public
 */
export const ubiquitiApiRef = createApiRef<UbiquitiApi>({
  id: 'plugin.ubiquiti.api',
});

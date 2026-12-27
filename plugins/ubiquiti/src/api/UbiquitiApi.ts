import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  UbiquitiAssociationChange,
  UbiquitiAssociationPreview,
  UbiquitiAssociationResult,
  UbiquitiClientImport,
  UbiquitiConnectedClientList,
  UbiquitiDeviceList,
  UbiquitiImportPreview,
  UbiquitiImportResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/**
 * Reads Ubiquiti UniFi sites live, and changes what the catalog has for them.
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
   * Adds the clients to the catalog repo, by pull request. Needs
   * `ubiquiti.client.import`. With `direct`, commits them to the base branch
   * instead, which needs `ubiquiti.client.import-direct` too.
   */
  importClients(
    site: UbiquitiSiteRef,
    clients: UbiquitiClientImport[],
    options?: { direct?: boolean },
  ): Promise<UbiquitiImportResult>;

  /**
   * What associating entities with a site, or undoing that, would change in
   * the catalog repo, and what is wrong with it. Needs
   * `ubiquiti.entity.associate`.
   */
  previewAssociation(
    site: UbiquitiSiteRef,
    changes: UbiquitiAssociationChange[],
  ): Promise<UbiquitiAssociationPreview>;

  /**
   * Opens a pull request that associates entities with a site, or undoes
   * that. Needs `ubiquiti.entity.associate`.
   */
  associateEntities(
    site: UbiquitiSiteRef,
    changes: UbiquitiAssociationChange[],
  ): Promise<UbiquitiAssociationResult>;
}

/**
 * The API reference for {@link UbiquitiApi}.
 *
 * @public
 */
export const ubiquitiApiRef = createApiRef<UbiquitiApi>({
  id: 'plugin.ubiquiti.api',
});

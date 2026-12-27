import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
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
import { UbiquitiApi } from './UbiquitiApi';

/** What a response has, or its error. */
async function bodyOf<T>(response: {
  ok: boolean;
  json: () => Promise<T>;
}): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link UbiquitiApi}, using the client generated from the
 * Ubiquiti backend's OpenAPI spec. Cards that ask for the same site at the
 * same time share one request.
 *
 * @public
 */
export class UbiquitiClient implements UbiquitiApi {
  private readonly client: DefaultApiClient;
  private readonly pending = new Map<string, Promise<UbiquitiDeviceList>>();

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  listDevices(site: UbiquitiSiteRef): Promise<UbiquitiDeviceList> {
    const key = JSON.stringify([site.console, site.site]);
    let request = this.pending.get(key);
    if (!request) {
      request = this.fetchDevices(site).finally(() => this.pending.delete(key));
      this.pending.set(key, request);
    }
    return request;
  }

  private async fetchDevices({ console, site }: UbiquitiSiteRef) {
    return bodyOf(await this.client.listDevices({ path: { console, site } }));
  }

  async listClients({
    console,
    site,
  }: UbiquitiSiteRef): Promise<UbiquitiConnectedClientList> {
    return bodyOf(await this.client.listClients({ path: { console, site } }));
  }

  async previewImport(
    { console, site }: UbiquitiSiteRef,
    clients: UbiquitiClientImport[],
  ): Promise<UbiquitiImportPreview> {
    return bodyOf(
      await this.client.previewImport({
        path: { console, site },
        body: { clients },
      }),
    );
  }

  async importClients(
    { console, site }: UbiquitiSiteRef,
    clients: UbiquitiClientImport[],
    options: { direct?: boolean } = {},
  ): Promise<UbiquitiImportResult> {
    return bodyOf(
      await this.client.importClients({
        path: { console, site },
        body: { clients, ...(options.direct && { direct: true }) },
      }),
    );
  }

  async previewAssociation(
    { console, site }: UbiquitiSiteRef,
    changes: UbiquitiAssociationChange[],
  ): Promise<UbiquitiAssociationPreview> {
    return bodyOf(
      await this.client.previewAssociation({
        path: { console, site },
        body: { changes },
      }),
    );
  }

  async associateEntities(
    { console, site }: UbiquitiSiteRef,
    changes: UbiquitiAssociationChange[],
  ): Promise<UbiquitiAssociationResult> {
    return bodyOf(
      await this.client.associateEntities({
        path: { console, site },
        body: { changes },
      }),
    );
  }
}

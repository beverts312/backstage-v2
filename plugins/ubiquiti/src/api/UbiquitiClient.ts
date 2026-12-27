import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  UbiquitiDeviceList,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UbiquitiApi } from './UbiquitiApi';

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
    const response = await this.client.listDevices({ path: { console, site } });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }
}

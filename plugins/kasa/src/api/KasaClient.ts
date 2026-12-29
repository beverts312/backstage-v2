import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  KasaDevice,
  KasaDeviceList,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaApi } from './KasaApi';

async function read<T>(
  response: Pick<Response, 'ok'> & { json(): Promise<T> },
): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link KasaApi}, using the client generated from the Kasa
 * backend's OpenAPI spec.
 *
 * @public
 */
export class KasaClient implements KasaApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listDevices(): Promise<KasaDeviceList> {
    return read(await this.client.listDevices({}));
  }

  async getDevice(entityRef: string): Promise<KasaDevice> {
    return read(
      await this.client.getDevice({ path: parseEntityRef(entityRef) }),
    );
  }

  async changeState(
    entityRef: string,
    change: KasaStateChange,
  ): Promise<KasaDevice> {
    return read(
      await this.client.changeState({
        path: parseEntityRef(entityRef),
        body: change,
      }),
    );
  }
}

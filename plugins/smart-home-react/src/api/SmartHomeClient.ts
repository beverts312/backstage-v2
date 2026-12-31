import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  DeviceChange,
  DeviceItem,
  DeviceProviderInfo,
  LiveRequest,
  LiveVideo,
  MAX_DEVICES_PER_REQUEST,
  SnapshotResult,
} from '@beverts312/backstage-plugin-smart-home-common';
import { SmartHomeApi } from './SmartHomeApi';

async function check(response: Pick<Response, 'ok'>) {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
}

async function read<T>(
  response: Pick<Response, 'ok'> & { json(): Promise<T> },
): Promise<T> {
  await check(response);
  return response.json();
}

function pathOf(entityRef: string) {
  const { namespace, name } = parseEntityRef(entityRef);
  return { namespace, name };
}

/**
 * The default {@link SmartHomeApi}, using the client generated from the backend's OpenAPI
 * spec.
 *
 * @public
 */
export class SmartHomeClient implements SmartHomeApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getDevice(entityRef: string): Promise<DeviceItem> {
    return read(await this.client.getDevice({ path: pathOf(entityRef) }));
  }

  async getDevices(entityRefs: string[]): Promise<DeviceItem[]> {
    const parts: string[][] = [];
    for (let i = 0; i < entityRefs.length; i += MAX_DEVICES_PER_REQUEST) {
      parts.push(entityRefs.slice(i, i + MAX_DEVICES_PER_REQUEST));
    }
    const responses = await Promise.all(
      parts.map(async part =>
        read(
          await this.client.getDevicesByRefs({ body: { entityRefs: part } }),
        ),
      ),
    );
    return responses.flatMap(({ items }) => items);
  }

  async changeDevice(
    entityRef: string,
    change: DeviceChange,
  ): Promise<DeviceItem> {
    return read(
      await this.client.changeDevice({
        path: pathOf(entityRef),
        body: change,
      }),
    );
  }

  async listProviders(): Promise<DeviceProviderInfo[]> {
    return (await read(await this.client.getProviders({}))).items;
  }

  async getSnapshot(entityRef: string): Promise<SnapshotResult> {
    return read(await this.client.getSnapshot({ path: pathOf(entityRef) }));
  }

  async startLive(entityRef: string, request: LiveRequest): Promise<LiveVideo> {
    return read(
      await this.client.startLive({ path: pathOf(entityRef), body: request }),
    );
  }

  async endLive(id: string): Promise<void> {
    await check(await this.client.endLive({ path: { id } }));
  }
}

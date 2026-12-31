import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  DeviceCapability,
  DeviceChange,
  DeviceItem,
  DeviceProblem,
  DeviceProviderInfo,
  LiveRequest,
  LiveVideo,
  MAX_DEVICES_PER_REQUEST,
  SnapshotResult,
} from '@beverts312/backstage-plugin-smart-home-common';
import { SmartHomeApi } from './SmartHomeApi';

/** How long to wait for other devices to ask for in the same request. */
const BATCH_MS = 10;

/** The statuses that the backend has for one device. */
const STATUSES: Partial<Record<DeviceProblem['reason'], number>> = {
  invalid: 400,
  'not-a-device': 400,
  'not-allowed': 403,
  unavailable: 503,
};

/** The error that asking for only this device would have had. */
function toError({ message, reason }: DeviceProblem): Promise<Error> {
  const status = STATUSES[reason] ?? 404;
  return ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'DeviceError', message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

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
  /** What is about to be asked for, by provider. */
  private readonly batches = new Map<
    string,
    { entityRefs: Set<string>; items: Promise<Map<string, DeviceItem>> }
  >();

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getDevice(
    entityRef: string,
    options: { provider?: string } = {},
  ): Promise<DeviceItem> {
    const { provider } = options;
    if (provider === undefined) {
      return read(await this.client.getDevice({ path: pathOf(entityRef) }));
    }
    const item = (await this.addToBatch(provider, entityRef)).get(entityRef);
    if (!item?.state) {
      throw await toError(
        item?.problem ?? { reason: 'unavailable', message: 'It has no state' },
      );
    }
    return item;
  }

  /** Gives all of the batch, once it is there. */
  private addToBatch(
    provider: string,
    entityRef: string,
  ): Promise<Map<string, DeviceItem>> {
    let batch = this.batches.get(provider);
    if (!batch) {
      const entityRefs = new Set<string>();
      const load = async () => {
        await new Promise(resolve => setTimeout(resolve, BATCH_MS));
        this.batches.delete(provider);
        const items = await this.getDevices([...entityRefs]);
        return new Map(items.map(item => [item.entityRef, item]));
      };
      batch = { entityRefs, items: load() };
      this.batches.set(provider, batch);
    }
    batch.entityRefs.add(entityRef);
    return batch.items;
  }

  async getDevices(
    entityRefs: string[],
    { capabilities }: { capabilities?: DeviceCapability[] } = {},
  ): Promise<DeviceItem[]> {
    const parts: string[][] = [];
    for (let i = 0; i < entityRefs.length; i += MAX_DEVICES_PER_REQUEST) {
      parts.push(entityRefs.slice(i, i + MAX_DEVICES_PER_REQUEST));
    }
    const responses = await Promise.all(
      parts.map(async part =>
        read(
          await this.client.getDevicesByRefs({
            body: { entityRefs: part, capabilities },
          }),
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

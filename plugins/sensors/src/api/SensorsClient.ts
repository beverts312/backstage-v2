import { CompoundEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  MAX_SENSORS_PER_REQUEST,
  SensorResponse,
  SensorsByRefsResponse,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorsApi } from './SensorsApi';

async function read<T>(
  response: Pick<Response, 'ok'> & { json(): Promise<T> },
): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link SensorsApi}, using the client generated from the sensors
 * backend's OpenAPI spec.
 *
 * @public
 */
export class SensorsClient implements SensorsApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getSensor(entityRef: CompoundEntityRef): Promise<SensorResponse> {
    const { kind, namespace, name } = entityRef;
    return read(
      await this.client.getSensor({ path: { kind, namespace, name } }),
    );
  }

  async getSensors(entityRefs: string[]): Promise<SensorsByRefsResponse> {
    const parts: string[][] = [];
    for (let i = 0; i < entityRefs.length; i += MAX_SENSORS_PER_REQUEST) {
      parts.push(entityRefs.slice(i, i + MAX_SENSORS_PER_REQUEST));
    }
    const responses = await Promise.all(
      parts.map(async part =>
        read(
          await this.client.getSensorsByRefs({ body: { entityRefs: part } }),
        ),
      ),
    );
    return {
      staleAfterMs: responses[0]?.staleAfterMs ?? 0,
      items: responses.flatMap(({ items }) => items),
    };
  }
}

import { CompoundEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  SensorResponse,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorsApi } from './SensorsApi';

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
    const response = await this.client.getSensor({
      path: { kind, namespace, name },
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
    return response.json();
  }
}

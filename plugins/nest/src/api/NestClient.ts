import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  NestStateChange,
  NestThermostatList,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import { NestApi } from './NestApi';

async function read<T>(
  response: Pick<Response, 'ok'> & { json(): Promise<T> },
): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link NestApi}, using the client generated from the Nest
 * backend's OpenAPI spec.
 *
 * @public
 */
export class NestClient implements NestApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listThermostats(): Promise<NestThermostatList> {
    return read(await this.client.listThermostats({}));
  }

  async getThermostat(deviceId: string): Promise<NestThermostatWithState> {
    return read(await this.client.getThermostat({ path: { deviceId } }));
  }

  async changeState(
    deviceId: string,
    change: NestStateChange,
  ): Promise<NestThermostatWithState> {
    return read(
      await this.client.changeState({ path: { deviceId }, body: change }),
    );
  }
}

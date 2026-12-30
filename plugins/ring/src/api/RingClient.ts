import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  RingLinkInfo,
} from '@beverts312/backstage-plugin-ring-common';
import { RingApi } from './RingApi';

async function check<T extends Pick<Response, 'ok'>>(response: T): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as unknown as Response);
  }
  return response;
}

/**
 * The default {@link RingApi}, using the client generated from the Ring backend's OpenAPI
 * spec.
 *
 * @public
 */
export class RingClient implements RingApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getLink(): Promise<RingLinkInfo> {
    return (await check(await this.client.getLink({}))).json();
  }

  async claimLink(claim: {
    nonce: string;
    time: string;
  }): Promise<RingLinkInfo> {
    return (await check(await this.client.claimLink({ body: claim }))).json();
  }

  async unlink(): Promise<void> {
    await check(await this.client.unlink({}));
  }
}

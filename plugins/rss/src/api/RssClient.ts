import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  DefaultApiClient,
  Feed,
  FeedItems,
  TypedResponse,
} from '@beverts312/backstage-plugin-rss-common';
import { RssApi } from './RssApi';

async function parse<T>(response: TypedResponse<T>): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link RssApi}, using the client generated from the rss
 * backend's OpenAPI spec.
 *
 * @public
 */
export class RssClient implements RssApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listFeeds(): Promise<Feed[]> {
    return (await parse(await this.client.listFeeds({}))).items;
  }

  async listFeedItems(
    feedId: string,
    options: { limit?: number } = {},
  ): Promise<FeedItems> {
    return parse(
      await this.client.listFeedItems({
        path: { feedId },
        query: { limit: options.limit },
      }),
    );
  }
}

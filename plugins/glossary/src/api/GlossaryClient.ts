import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  DefaultApiClient,
  GlossaryTerm,
  TermList,
  TermRevisionList,
  TypedResponse,
} from '@internal/backstage-plugin-glossary-common';
import { GlossaryApi, ListTermsQuery } from './GlossaryApi';

/**
 * The default {@link GlossaryApi}, using the client generated from the
 * glossary backend's OpenAPI spec.
 *
 * @public
 */
export class GlossaryClient implements GlossaryApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async listTerms(query: ListTermsQuery = {}): Promise<TermList> {
    return parse(await this.client.listTerms({ query }));
  }

  async getTerm(termRef: string): Promise<GlossaryTerm> {
    return parse(await this.client.getTerm({ path: { termRef } }));
  }

  async listTermRevisions(
    termRef: string,
    page: { limit?: number; offset?: number } = {},
  ): Promise<TermRevisionList> {
    return parse(
      await this.client.listTermRevisions({ path: { termRef }, query: page }),
    );
  }
}

/** Returns the body of a successful response, or throws a ResponseError. */
async function parse<T>(response: TypedResponse<T>): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

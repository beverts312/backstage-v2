import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  ChangeRequest,
  ChangeRequestInput,
  ChangeRequestList,
  DefaultApiClient,
  GlossaryTerm,
  TermImportResult,
  TermInput,
  TermList,
  TermRevision,
  TermRevisionList,
  TypedResponse,
} from '@beverts312/backstage-plugin-glossary-common';
import {
  GlossaryApi,
  ListChangeRequestsQuery,
  ListTermsQuery,
} from './GlossaryApi';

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

  async createTerm(input: TermInput): Promise<GlossaryTerm> {
    return parse(await this.client.createTerm({ body: input }));
  }

  async importTerms(
    csv: string,
    options: { dryRun?: boolean } = {},
  ): Promise<TermImportResult> {
    return parse(
      await this.client.importTerms({
        body: { csv, dryRun: options.dryRun ?? false },
      }),
    );
  }

  async updateTerm(
    termRef: string,
    request: { term: TermInput; baseRevisionId: string },
  ): Promise<GlossaryTerm> {
    return parse(
      await this.client.updateTerm({ path: { termRef }, body: request }),
    );
  }

  async deleteTerm(termRef: string): Promise<void> {
    const response = await this.client.deleteTerm({ path: { termRef } });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
  }

  async createChangeRequest(input: ChangeRequestInput): Promise<ChangeRequest> {
    return parse(await this.client.createChangeRequest({ body: input }));
  }

  async getChangeRequest(id: string): Promise<ChangeRequest> {
    return parse(
      await this.client.getChangeRequest({ path: { changeRequestId: id } }),
    );
  }

  async withdrawChangeRequest(id: string): Promise<ChangeRequest> {
    return parse(
      await this.client.withdrawChangeRequest({
        path: { changeRequestId: id },
      }),
    );
  }

  async listChangeRequests(
    query: ListChangeRequestsQuery = {},
  ): Promise<ChangeRequestList> {
    return parse(await this.client.listChangeRequests({ query }));
  }

  async getTermRevision(
    termRef: string,
    revisionId: string,
  ): Promise<TermRevision> {
    return parse(
      await this.client.getTermRevision({ path: { termRef, revisionId } }),
    );
  }

  async approveChangeRequest(
    id: string,
    comment?: string,
  ): Promise<ChangeRequest> {
    return parse(
      await this.client.approveChangeRequest({
        path: { changeRequestId: id },
        body: comment ? { comment } : {},
      }),
    );
  }

  async rejectChangeRequest(
    id: string,
    comment: string,
  ): Promise<ChangeRequest> {
    return parse(
      await this.client.rejectChangeRequest({
        path: { changeRequestId: id },
        body: { comment },
      }),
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

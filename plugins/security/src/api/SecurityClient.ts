import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  ApplicationPosture,
  DefaultApiClient,
  EntityPosture,
  FindingList,
  ImportPoliciesRequest,
  ListFindings,
  ListPolicies,
  Policy,
  PolicyImportResult,
  PolicyList,
} from '@beverts312/backstage-plugin-security-common';
import { SecurityApi } from './SecurityApi';

/** What a response has, or its error. */
async function bodyOf<T>(response: {
  ok: boolean;
  json: () => Promise<T>;
}): Promise<T> {
  if (!response.ok) {
    throw await ResponseError.fromResponse(response as Response);
  }
  return response.json();
}

/**
 * The default {@link SecurityApi}, using the client generated from the
 * Security backend's OpenAPI spec.
 *
 * @public
 */
export class SecurityClient implements SecurityApi {
  private readonly client: DefaultApiClient;

  constructor(options: { discoveryApi: DiscoveryApi; fetchApi: FetchApi }) {
    this.client = new DefaultApiClient(options);
  }

  async getEntityPosture(entityRef: string): Promise<EntityPosture> {
    const path = parseEntityRef(entityRef);
    return bodyOf(await this.client.getEntityPosture({ path }));
  }

  async getApplicationPosture(entityRef: string): Promise<ApplicationPosture> {
    const path = parseEntityRef(entityRef);
    return bodyOf(await this.client.getApplicationPosture({ path }));
  }

  async listFindings(query: ListFindings['query']): Promise<FindingList> {
    return bodyOf(await this.client.listFindings({ query }));
  }

  async getPolicy(id: string): Promise<Policy> {
    return bodyOf(await this.client.getPolicy({ path: { policyId: id } }));
  }

  async listPolicies(query: ListPolicies['query']): Promise<PolicyList> {
    return bodyOf(await this.client.listPolicies({ query }));
  }

  async importPolicies(
    request: ImportPoliciesRequest,
  ): Promise<PolicyImportResult> {
    return bodyOf(await this.client.importPolicies({ body: request }));
  }
}

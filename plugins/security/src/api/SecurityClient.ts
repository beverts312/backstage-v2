import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { DiscoveryApi, FetchApi } from '@backstage/frontend-plugin-api';
import {
  ApplicationPosture,
  ChangePolicyStateRequest,
  CreateFrameworkRequest,
  CreatePolicyRequest,
  DecideExemptionRequest,
  DefaultApiClient,
  EntityPosture,
  Exemption,
  ExemptionList,
  FindingList,
  Framework,
  FrameworkPosture,
  FrameworkPostureList,
  FrameworkSummary,
  ImportPoliciesRequest,
  ListEntities,
  ListExemptions,
  ListFindings,
  ListPolicies,
  ListVulnerabilities,
  Overview,
  Policy,
  PolicyControl,
  PolicyImportResult,
  PolicyList,
  PolicyRevisionList,
  PostureSummaryList,
  RequestExemptionRequest,
  UpdateFrameworkRequest,
  UpdatePolicyRequest,
  VulnerabilityDetails,
  VulnerabilityList,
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

  async getOverview(): Promise<Overview> {
    return bodyOf(await this.client.getOverview({}));
  }

  async listEntities(
    query: ListEntities['query'],
  ): Promise<PostureSummaryList> {
    return bodyOf(await this.client.listEntities({ query }));
  }

  async listFindings(query: ListFindings['query']): Promise<FindingList> {
    return bodyOf(await this.client.listFindings({ query }));
  }

  async listVulnerabilities(
    query: ListVulnerabilities['query'],
  ): Promise<VulnerabilityList> {
    return bodyOf(await this.client.listVulnerabilities({ query }));
  }

  async getVulnerability(id: string): Promise<VulnerabilityDetails> {
    const path = { vulnerabilityId: id };
    return bodyOf(await this.client.getVulnerability({ path }));
  }

  async getPolicy(id: string): Promise<Policy> {
    return bodyOf(await this.client.getPolicy({ path: { policyId: id } }));
  }

  async listPolicies(query: ListPolicies['query']): Promise<PolicyList> {
    return bodyOf(await this.client.listPolicies({ query }));
  }

  async listPolicyCategories(): Promise<string[]> {
    return (await bodyOf(await this.client.listPolicyCategories({}))).items;
  }

  async listPolicyRevisions(
    id: string,
    page: { limit: number; offset: number },
  ): Promise<PolicyRevisionList> {
    const path = { policyId: id };
    return bodyOf(await this.client.listPolicyRevisions({ path, query: page }));
  }

  async createPolicy(request: CreatePolicyRequest): Promise<Policy> {
    return bodyOf(await this.client.createPolicy({ body: request }));
  }

  async updatePolicy(
    id: string,
    request: UpdatePolicyRequest,
  ): Promise<Policy> {
    const path = { policyId: id };
    return bodyOf(await this.client.updatePolicy({ path, body: request }));
  }

  async changePolicyState(
    id: string,
    request: ChangePolicyStateRequest,
  ): Promise<Policy> {
    const path = { policyId: id };
    return bodyOf(await this.client.changePolicyState({ path, body: request }));
  }

  async importPolicies(
    request: ImportPoliciesRequest,
  ): Promise<PolicyImportResult> {
    return bodyOf(await this.client.importPolicies({ body: request }));
  }

  async listFrameworks(): Promise<FrameworkSummary[]> {
    return (await bodyOf(await this.client.listFrameworks({}))).items;
  }

  async listFrameworkPostures(): Promise<FrameworkPostureList> {
    return bodyOf(await this.client.listFrameworkPostures({}));
  }

  async getFramework(id: string): Promise<Framework> {
    const path = { frameworkId: id };
    return bodyOf(await this.client.getFramework({ path }));
  }

  async getFrameworkPosture(id: string): Promise<FrameworkPosture> {
    const path = { frameworkId: id };
    return bodyOf(await this.client.getFrameworkPosture({ path }));
  }

  async createFramework(request: CreateFrameworkRequest): Promise<Framework> {
    return bodyOf(await this.client.createFramework({ body: request }));
  }

  async updateFramework(
    id: string,
    request: UpdateFrameworkRequest,
  ): Promise<Framework> {
    const path = { frameworkId: id };
    return bodyOf(await this.client.updateFramework({ path, body: request }));
  }

  async deleteFramework(id: string, baseRevision: number): Promise<void> {
    const response = await this.client.deleteFramework({
      path: { frameworkId: id },
      query: { baseRevision },
    });
    if (!response.ok) {
      throw await ResponseError.fromResponse(response as Response);
    }
  }

  async listPolicyControls(policyId: string): Promise<PolicyControl[]> {
    const path = { policyId };
    return (await bodyOf(await this.client.listPolicyControls({ path }))).items;
  }

  async listExemptions(query: ListExemptions['query']): Promise<ExemptionList> {
    return bodyOf(await this.client.listExemptions({ query }));
  }

  async requestExemption(request: RequestExemptionRequest): Promise<Exemption> {
    return bodyOf(await this.client.requestExemption({ body: request }));
  }

  async decideExemption(
    id: string,
    request: DecideExemptionRequest,
  ): Promise<Exemption> {
    const path = { exemptionId: id };
    return bodyOf(await this.client.decideExemption({ path, body: request }));
  }
}

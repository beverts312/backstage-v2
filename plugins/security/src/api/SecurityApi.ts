import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  ApplicationPosture,
  ChangePolicyStateRequest,
  CreateFrameworkRequest,
  CreatePolicyRequest,
  DecideExemptionRequest,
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

/**
 * Reads and changes security policies, and reads how catalog entities do on them.
 *
 * @public
 */
export interface SecurityApi {
  /** One entity by itself. */
  getEntityPosture(entityRef: string): Promise<EntityPosture>;
  /** A system or component, with its parts and the resources they use. */
  getApplicationPosture(entityRef: string): Promise<ApplicationPosture>;
  /** Counts over all entities whose findings the user may see. */
  getOverview(): Promise<Overview>;
  /** Those same entities, worst first. */
  listEntities(query: ListEntities['query']): Promise<PostureSummaryList>;
  listFindings(query: ListFindings['query']): Promise<FindingList>;
  /** Each open vulnerability of those entities once, worst first. */
  listVulnerabilities(
    query: ListVulnerabilities['query'],
  ): Promise<VulnerabilityList>;
  /** One of these by any of its IDs, with the applications that it affects. */
  getVulnerability(id: string): Promise<VulnerabilityDetails>;
  getPolicy(id: string): Promise<Policy>;
  listPolicies(query: ListPolicies['query']): Promise<PolicyList>;
  /** The categories that policies have, sorted. */
  listPolicyCategories(): Promise<string[]>;
  /** What a policy was after each change, newest first. */
  listPolicyRevisions(
    id: string,
    page: { limit: number; offset: number },
  ): Promise<PolicyRevisionList>;
  /** Creates a draft. */
  createPolicy(request: CreatePolicyRequest): Promise<Policy>;
  updatePolicy(id: string, request: UpdatePolicyRequest): Promise<Policy>;
  changePolicyState(
    id: string,
    request: ChangePolicyStateRequest,
  ): Promise<Policy>;
  /** Saves all of a bundle or, if something is in the way, nothing. */
  importPolicies(request: ImportPoliciesRequest): Promise<PolicyImportResult>;
  listFrameworks(): Promise<FrameworkSummary[]>;
  /** How many controls of each framework have each status. */
  listFrameworkPostures(): Promise<FrameworkPostureList>;
  getFramework(id: string): Promise<Framework>;
  /** How each control does, over entities whose findings the user may see. */
  getFrameworkPosture(id: string): Promise<FrameworkPosture>;
  createFramework(request: CreateFrameworkRequest): Promise<Framework>;
  updateFramework(
    id: string,
    request: UpdateFrameworkRequest,
  ): Promise<Framework>;
  deleteFramework(id: string, baseRevision: number): Promise<void>;
  /** The controls that a policy supports. */
  listPolicyControls(policyId: string): Promise<PolicyControl[]>;
  /** Those of entities whose findings the user may see. */
  listExemptions(query: ListExemptions['query']): Promise<ExemptionList>;
  requestExemption(request: RequestExemptionRequest): Promise<Exemption>;
  /** Approves, rejects or revokes one. */
  decideExemption(
    id: string,
    request: DecideExemptionRequest,
  ): Promise<Exemption>;
}

/** @public */
export const securityApiRef = createApiRef<SecurityApi>({
  id: 'plugin.security.api',
});

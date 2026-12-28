import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  ApplicationPosture,
  EntityPosture,
  FindingList,
  ImportPoliciesRequest,
  ListFindings,
  ListPolicies,
  Policy,
  PolicyImportResult,
  PolicyList,
} from '@beverts312/backstage-plugin-security-common';

/**
 * Reads and imports security policies, and reads how catalog entities do on them.
 *
 * @public
 */
export interface SecurityApi {
  /** One entity by itself. */
  getEntityPosture(entityRef: string): Promise<EntityPosture>;
  /** A system or component, with its parts and the resources they use. */
  getApplicationPosture(entityRef: string): Promise<ApplicationPosture>;
  listFindings(query: ListFindings['query']): Promise<FindingList>;
  getPolicy(id: string): Promise<Policy>;
  listPolicies(query: ListPolicies['query']): Promise<PolicyList>;
  /** Saves all of a bundle or, if something is in the way, nothing. */
  importPolicies(request: ImportPoliciesRequest): Promise<PolicyImportResult>;
}

/** @public */
export const securityApiRef = createApiRef<SecurityApi>({
  id: 'plugin.security.api',
});

import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  ApplicationPosture,
  EntityPosture,
  FindingList,
  ListFindings,
  Policy,
} from '@beverts312/backstage-plugin-security-common';

/**
 * Reads security policies, and how catalog entities do on them.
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
}

/** @public */
export const securityApiRef = createApiRef<SecurityApi>({
  id: 'plugin.security.api',
});

/**
 * Indexes security policies for Backstage search. Findings and CVEs are never
 * indexed.
 *
 * @packageDocumentation
 */

export { searchModuleSecurityCollator as default } from './module';
export {
  SecurityPolicyCollatorFactory,
  SECURITY_POLICY_SEARCH_TYPE,
} from './collators/SecurityPolicyCollatorFactory';
export type { SecurityPolicyDocument } from './collators/SecurityPolicyCollatorFactory';

import { ResponseError } from '@backstage/errors';
import {
  complianceOf,
  EntityPosture,
  Overview,
  PolicySeverityCounts,
  PolicyStatusCounts,
  PostureSummary,
  VulnerabilitySeverityCounts,
} from '@beverts312/backstage-plugin-security-common';
import { SecurityApi } from '../api';

interface Counts {
  entityRef?: string;
  policies?: Partial<PolicyStatusCounts>;
  failing?: Partial<PolicySeverityCounts>;
  vulnerabilities?: Partial<VulnerabilitySeverityCounts>;
  exemptVulnerabilities?: number;
  lastScannedAt?: string;
}

/** With zeros for what isn't given. */
export function summary(counts: Counts = {}): PostureSummary {
  const policies = {
    pass: 0,
    fail: 0,
    exempt: 0,
    error: 0,
    stale: 0,
    notEvaluated: 0,
    ...counts.policies,
  };
  const severities = { critical: 0, high: 0, medium: 0, low: 0 };
  return {
    entityRef: 'resource:default/thing',
    exemptVulnerabilities: 0,
    ...counts,
    compliance: complianceOf(policies),
    policies,
    failing: { ...severities, ...counts.failing },
    vulnerabilities: { ...severities, unknown: 0, ...counts.vulnerabilities },
  };
}

export const entityPosture = (counts?: Counts): EntityPosture => ({
  summary: summary(counts),
  policies: [],
  scans: [],
});

const noSeverities = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };

/** Of someone who may see everything, while there is nothing. */
export const overview = (more: Partial<Overview> = {}): Overview => ({
  isLimited: false,
  entities: [],
  openFindings: noSeverities,
  exemptFindings: 0,
  vulnerabilities: noSeverities,
  exemptVulnerabilities: 0,
  ...more,
});

const notExpected = async () => {
  throw new Error('Not expected');
};

/** What the client throws when the backend answers with this status. */
export const failure = (status: number) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message: 'It broke' },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

/** An API that knows of nothing, except for what is given. */
export function mockApi(overrides: Partial<SecurityApi> = {}) {
  const api: SecurityApi = {
    getEntityPosture: async () => entityPosture(),
    getApplicationPosture: async () => ({
      summary: summary(),
      hasHiddenParts: false,
      parts: [summary()],
    }),
    getOverview: async () => overview(),
    listEntities: async () => ({ items: [], totalCount: 0 }),
    listFindings: async () => ({ items: [], totalCount: 0 }),
    listVulnerabilities: async () => ({ items: [], totalCount: 0 }),
    getVulnerability: async () => {
      throw await failure(404);
    },
    getPolicy: async () => {
      throw new Error('No such policy');
    },
    listPolicies: async () => ({ items: [], totalCount: 0 }),
    listPolicyCategories: async () => [],
    listPolicyRevisions: async () => ({ items: [], totalCount: 0 }),
    createPolicy: notExpected,
    updatePolicy: notExpected,
    changePolicyState: notExpected,
    importPolicies: notExpected,
    listFrameworks: async () => [],
    listFrameworkPostures: async () => ({ isLimited: false, items: [] }),
    getFramework: async () => {
      throw await failure(404);
    },
    getFrameworkPosture: async () => ({
      isLimited: false,
      controls: [],
      policies: [],
    }),
    createFramework: notExpected,
    updateFramework: notExpected,
    deleteFramework: notExpected,
    listPolicyControls: async () => [],
    listExemptions: async () => ({ items: [], totalCount: 0 }),
    requestExemption: notExpected,
    decideExemption: notExpected,
    ...overrides,
  };
  return {
    getEntityPosture: jest.fn(api.getEntityPosture),
    getApplicationPosture: jest.fn(api.getApplicationPosture),
    getOverview: jest.fn(api.getOverview),
    listEntities: jest.fn(api.listEntities),
    listFindings: jest.fn(api.listFindings),
    listVulnerabilities: jest.fn(api.listVulnerabilities),
    getVulnerability: jest.fn(api.getVulnerability),
    getPolicy: jest.fn(api.getPolicy),
    listPolicies: jest.fn(api.listPolicies),
    listPolicyCategories: jest.fn(api.listPolicyCategories),
    listPolicyRevisions: jest.fn(api.listPolicyRevisions),
    createPolicy: jest.fn(api.createPolicy),
    updatePolicy: jest.fn(api.updatePolicy),
    changePolicyState: jest.fn(api.changePolicyState),
    importPolicies: jest.fn(api.importPolicies),
    listFrameworks: jest.fn(api.listFrameworks),
    listFrameworkPostures: jest.fn(api.listFrameworkPostures),
    getFramework: jest.fn(api.getFramework),
    getFrameworkPosture: jest.fn(api.getFrameworkPosture),
    createFramework: jest.fn(api.createFramework),
    updateFramework: jest.fn(api.updateFramework),
    deleteFramework: jest.fn(api.deleteFramework),
    listPolicyControls: jest.fn(api.listPolicyControls),
    listExemptions: jest.fn(api.listExemptions),
    requestExemption: jest.fn(api.requestExemption),
    decideExemption: jest.fn(api.decideExemption),
  };
}

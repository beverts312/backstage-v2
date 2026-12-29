import { AuthService, DiscoveryService } from '@backstage/backend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  DocumentCollatorFactory,
  IndexableDocument,
} from '@backstage/plugin-search-common';
import {
  DefaultApiClient,
  PolicySeverity,
  PolicyState,
  PolicySummary,
  SECURITY_PLUGIN_ID,
  securityPolicyReadPermission,
} from '@beverts312/backstage-plugin-security-common';
import { Readable } from 'node:stream';
import { plainLines } from './plainText';

/**
 * The search document type of security policies.
 *
 * @public
 */
export const SECURITY_POLICY_SEARCH_TYPE = 'security-policy';

/**
 * A security policy in the search index. It has nothing about who fails it.
 *
 * @public
 */
export interface SecurityPolicyDocument extends IndexableDocument {
  /** The policy's own name; `title` adds its ID. */
  name: string;
  /** The ID of the policy, such as `ACME_DB_01`. */
  policyId: string;
  category: string;
  severity: PolicySeverity;
  state: PolicyState;
  /** The start of the description as plain text. */
  summary: string;
}

/** Retired policies are no longer used, so they aren't in the index. */
const INDEXED_STATES: PolicyState[] = ['draft', 'enabled', 'disabled'];

/** Not the API's maximum, as a description can be 20,000 characters. */
const PAGE_SIZE = 200;

const MAX_SUMMARY_LENGTH = 200;

function toDocument(policy: PolicySummary): SecurityPolicyDocument {
  const { id, name, category, severity, state, aliases } = policy;
  const lines = plainLines(policy.description ?? '');
  const summary = lines.join(' ');
  return {
    // The ID goes in the title, which the Postgres engine weights above the
    // text, so a search for an ID has its policy first.
    title: `${name} (${id})`,
    // The ID again, for engines that weight every field the same, such as Lunr.
    text: [id, ...aliases, category, ...lines].join('\n'),
    location: `/security/policies/${encodeURIComponent(id)}`,
    name,
    policyId: id,
    category,
    severity,
    state,
    summary:
      summary.length > MAX_SUMMARY_LENGTH
        ? `${summary.slice(0, MAX_SUMMARY_LENGTH - 1).trimEnd()}…`
        : summary,
  };
}

/**
 * Collates security policies for the search index, for everyone with
 * `security.policy.read`.
 *
 * Findings, CVEs and exemptions are not indexed, on purpose: they are a list of
 * what is weak, and who may see one depends on its entity.
 *
 * @public
 */
export class SecurityPolicyCollatorFactory implements DocumentCollatorFactory {
  readonly type = SECURITY_POLICY_SEARCH_TYPE;
  readonly visibilityPermission = securityPolicyReadPermission;

  private readonly auth: AuthService;
  private readonly client: DefaultApiClient;

  constructor(options: {
    auth: AuthService;
    discovery: DiscoveryService;
    fetch?: typeof fetch;
  }) {
    this.auth = options.auth;
    this.client = new DefaultApiClient({
      discoveryApi: options.discovery,
      fetchApi: { fetch: options.fetch ?? fetch },
    });
  }

  async getCollator(): Promise<Readable> {
    return Readable.from(this.execute());
  }

  private async *execute(): AsyncGenerator<SecurityPolicyDocument> {
    const { token } = await this.auth.getPluginRequestToken({
      onBehalfOf: await this.auth.getOwnServiceCredentials(),
      targetPluginId: SECURITY_PLUGIN_ID,
    });

    let offset = 0;
    for (;;) {
      const response = await this.client.listPolicies(
        {
          query: {
            state: INDEXED_STATES,
            withDescription: true,
            limit: PAGE_SIZE,
            offset,
          },
        },
        { token },
      );
      if (!response.ok) {
        throw await ResponseError.fromResponse(response as Response);
      }
      const page = await response.json();
      for (const policy of page.items) {
        yield toDocument(policy);
      }
      offset += page.items.length;
      if (page.items.length === 0 || offset >= page.totalCount) {
        return;
      }
    }
  }
}

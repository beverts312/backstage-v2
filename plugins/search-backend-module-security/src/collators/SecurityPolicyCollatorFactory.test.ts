import { mockServices } from '@backstage/backend-test-utils';
import {
  LunrSearchEngine,
  TestPipeline,
} from '@backstage/plugin-search-backend-node';
import {
  PolicySummary,
  securityPolicyReadPermission,
} from '@beverts312/backstage-plugin-security-common';
import { SecurityPolicyCollatorFactory } from './SecurityPolicyCollatorFactory';

const BASE_URL = 'http://security.test/api/security';

function makePolicy(overrides: Partial<PolicySummary> = {}): PolicySummary {
  return {
    id: 'EX_DB_01',
    name: 'Databases are backed up',
    category: 'Resilience',
    severity: 'critical',
    description:
      'Backups are kept for **at least 7 days**, as in [EX_DB_02](/security/policies/EX_DB_02).\n\n- _Test_ them',
    targets: [{ kind: 'Resource', type: 'database' }],
    aliases: ['fake-cloud/database-backups'],
    state: 'enabled',
    revision: 1,
    createdBy: 'user:default/admin',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedBy: 'user:default/admin',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** A fake security API that only has `GET /policies`. */
function fakeSecurity(policies: PolicySummary[]) {
  return jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname !== '/api/security/policies') {
      return json({ error: { name: 'NotAllowedError', message: 'No' } }, 403);
    }
    const limit = Number(url.searchParams.get('limit'));
    const offset = Number(url.searchParams.get('offset'));
    return json({
      items: policies.slice(offset, offset + limit),
      totalCount: policies.length,
    });
  });
}

function makeFactory(fetchImpl: typeof fetch) {
  return new SecurityPolicyCollatorFactory({
    auth: mockServices.auth(),
    discovery: {
      getBaseUrl: async () => BASE_URL,
      getExternalBaseUrl: async () => BASE_URL,
    },
    fetch: fetchImpl,
  });
}

async function collect(factory: SecurityPolicyCollatorFactory) {
  const documents = [];
  for await (const document of await factory.getCollator()) {
    documents.push(document);
  }
  return documents;
}

describe('SecurityPolicyCollatorFactory', () => {
  it('is only for those who may read policies', () => {
    const factory = makeFactory(fakeSecurity([]));
    expect(factory.type).toBe('security-policy');
    expect(factory.visibilityPermission).toBe(securityPolicyReadPermission);
  });

  it('turns each policy into a document', async () => {
    const [document] = await collect(makeFactory(fakeSecurity([makePolicy()])));

    expect(document).toEqual({
      title: 'Databases are backed up (EX_DB_01)',
      text: 'EX_DB_01\nfake-cloud/database-backups\nResilience\nBackups are kept for at least 7 days, as in EX_DB_02.\nTest them',
      location: '/security/policies/EX_DB_01',
      name: 'Databases are backed up',
      policyId: 'EX_DB_01',
      category: 'Resilience',
      severity: 'critical',
      state: 'enabled',
      summary:
        'Backups are kept for at least 7 days, as in EX_DB_02. Test them',
    });
  });

  it('shortens a long description, but indexes all of it', async () => {
    const description = `${'word '.repeat(100)}needle`;
    const [document] = await collect(
      makeFactory(fakeSecurity([makePolicy({ description })])),
    );
    expect(document.summary).toHaveLength(200);
    expect(document.summary).toMatch(/word…$/);
    expect(document.text).toContain('needle');
  });

  it('reads nothing but the policies in use, with a service token', async () => {
    const fetchImpl = fakeSecurity([makePolicy()]);
    await collect(makeFactory(fetchImpl));

    // Nothing about findings, CVEs or exemptions may get into the index.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    const { pathname, searchParams } = new URL(String(url));
    expect(pathname).toBe('/api/security/policies');
    expect(searchParams.getAll('state')).toEqual([
      'draft',
      'enabled',
      'disabled',
    ]);
    expect(new Headers(init?.headers).get('Authorization')).toMatch(
      /^Bearer mock-service-token:.*"target":"security"/,
    );
  });

  it('pages through every policy', async () => {
    const policies = Array.from({ length: 401 }, (_, i) =>
      makePolicy({ id: `P${i}`, aliases: [] }),
    );
    const fetchImpl = fakeSecurity(policies);

    const documents = await collect(makeFactory(fetchImpl));

    expect(new Set(documents.map(d => d.location)).size).toBe(401);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('fails the run when the policies cannot be read', async () => {
    const failing = async () =>
      json({ error: { name: 'Error', message: 'Unavailable' } }, 503);
    await expect(collect(makeFactory(failing))).rejects.toThrow(
      /Request failed with 503/,
    );
  });

  it('makes policies findable by ID, rule ID and description', async () => {
    const engine = new LunrSearchEngine({ logger: mockServices.logger.mock() });
    const factory = makeFactory(
      fakeSecurity([
        // Lunr also finds IDs that are almost the same, so this one doesn't
        // mention the other.
        makePolicy({ description: 'Backups are kept for 7 days.' }),
        makePolicy({
          id: 'EX_DB_02',
          name: 'Stored data is encrypted',
          description: 'A copied disk is of no use to a thief.',
          aliases: ['fake-cloud/encryption-at-rest'],
        }),
      ]),
    );
    const { error } = await TestPipeline.fromCollator(
      await factory.getCollator(),
    )
      .withIndexer(await engine.getIndexer(factory.type))
      .execute();
    expect(error).toBeUndefined();

    const topResult = async (term: string) =>
      (await engine.query({ term, types: ['security-policy'] })).results[0]
        ?.document.location;
    expect(
      await Promise.all(
        ['EX_DB_02', 'fake-cloud/encryption-at-rest', 'thief'].map(topResult),
      ),
    ).toEqual(Array(3).fill('/security/policies/EX_DB_02'));
  });
});

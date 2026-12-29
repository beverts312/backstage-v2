import { SecurityClient } from './SecurityClient';

function setup(status: number, body: object) {
  const fetch = jest.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const client = new SecurityClient({
    discoveryApi: { getBaseUrl: async () => 'http://test/api/security' },
    fetchApi: { fetch } as any,
  });
  return { client, fetch };
}

describe('SecurityClient', () => {
  it('reads the posture of entities and applications', async () => {
    const { client, fetch } = setup(200, { summary: {} });
    await expect(
      client.getEntityPosture('resource:default/orders-db'),
    ).resolves.toEqual({ summary: {} });
    await client.getApplicationPosture('system:prod/payments');
    await client.getPolicy('EX_DB_01');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://test/api/security/entities/resource/default/orders-db/posture',
      'http://test/api/security/applications/system/prod/payments/posture',
      'http://test/api/security/policies/EX_DB_01',
    ]);
  });

  it('lists findings', async () => {
    const { client, fetch } = setup(200, { items: [], totalCount: 0 });
    await client.listFindings({
      type: 'policy',
      state: 'open',
      applicationRef: 'system:default/payments',
      limit: 20,
    });
    const { searchParams } = new URL(fetch.mock.calls[0][0]);
    expect(Object.fromEntries(searchParams)).toEqual({
      type: 'policy',
      state: 'open',
      applicationRef: 'system:default/payments',
      limit: '20',
    });
  });

  it('lists vulnerabilities, and gets one by any ID', async () => {
    const { client, fetch } = setup(200, {});
    await client.listVulnerabilities({
      q: 'open ssl',
      severity: ['critical', 'high'],
      ownerRef: ['group:default/sre'],
      exempt: false,
    });
    await client.getVulnerability('SNYK/1 2');
    const [[listUrl], [oneUrl]] = fetch.mock.calls;
    const { pathname, searchParams } = new URL(listUrl);
    expect(pathname).toBe('/api/security/vulnerabilities');
    expect([...searchParams].sort()).toEqual([
      ['exempt', 'false'],
      ['ownerRef', 'group:default/sre'],
      ['q', 'open ssl'],
      ['severity', 'critical'],
      ['severity', 'high'],
    ]);
    expect(oneUrl).toBe(
      'http://test/api/security/vulnerabilities/SNYK%2F1%202',
    );
  });

  it('reads the overview and lists entities', async () => {
    const { client, fetch } = setup(200, {});
    await client.getOverview();
    await client.listEntities({
      kind: ['System', 'Component'],
      compliance: ['non-compliant'],
      ownerRef: ['group:default/sre'],
      limit: 5,
    });
    const [[overviewUrl], [entitiesUrl]] = fetch.mock.calls;
    expect(overviewUrl).toBe('http://test/api/security/overview');
    const { pathname, searchParams } = new URL(entitiesUrl);
    expect(pathname).toBe('/api/security/entities');
    expect([...searchParams]).toEqual(
      expect.arrayContaining([
        ['kind', 'System'],
        ['kind', 'Component'],
        ['compliance', 'non-compliant'],
        ['ownerRef', 'group:default/sre'],
        ['limit', '5'],
      ]),
    );
  });

  it('lists and imports policies', async () => {
    const { client, fetch } = setup(200, {});
    await client.listPolicies({ limit: 50, offset: 100 });
    await client.importPolicies({ bundle: '{}', dryRun: true });
    const [[listUrl], [importUrl, init]] = fetch.mock.calls;
    expect(listUrl).toBe(
      'http://test/api/security/policies?limit=50&offset=100',
    );
    expect(importUrl).toBe('http://test/api/security/policies/import');
    expect(JSON.parse(String(init?.body))).toEqual({
      bundle: '{}',
      dryRun: true,
    });
  });

  it('creates and changes policies', async () => {
    const { client, fetch } = setup(200, { items: ['Access'] });
    await expect(client.listPolicyCategories()).resolves.toEqual(['Access']);
    await client.listPolicyRevisions('a:b', { limit: 11, offset: 0 });
    const change = { state: 'enabled' as const, baseRevision: 2 };
    await client.changePolicyState('EX_1', change);
    const calls = fetch.mock.calls.map(([url, init]) => [
      init?.method,
      url.replace('http://test/api/security', ''),
      init?.body && JSON.parse(String(init.body)),
    ]);
    expect(calls).toEqual([
      ['GET', '/policy-categories', undefined],
      ['GET', '/policies/a%3Ab/revisions?limit=11&offset=0', undefined],
      ['POST', '/policies/EX_1/state', change],
    ]);
  });

  it('lists, requests and decides about exemptions', async () => {
    const { client, fetch } = setup(200, {});
    await client.listExemptions({
      state: ['requested', 'active'],
      entityRef: 'resource:default/orders-db',
    });
    const request = {
      entityRef: 'resource:default/orders-db',
      policyId: 'EX_1',
      reason: 'other' as const,
      comment: 'Why',
      endsAt: '2027-02-01T00:00:00Z',
    };
    await client.requestExemption(request);
    const decision = { decision: 'approve' as const, comment: 'Fine' };
    await client.decideExemption('1-2', decision);
    const calls = fetch.mock.calls.map(([url, init]) => [
      init?.method,
      decodeURIComponent(url.replace('http://test/api/security', '')),
      init?.body && JSON.parse(String(init.body)),
    ]);
    expect(calls).toEqual([
      [
        'GET',
        '/exemptions?state=requested&state=active&entityRef=resource:default/orders-db',
        undefined,
      ],
      ['POST', '/exemptions', request],
      ['POST', '/exemptions/1-2/decisions', decision],
    ]);
  });

  it('reads, changes and deletes frameworks', async () => {
    const { client, fetch } = setup(200, { items: [] });
    await expect(client.listFrameworks()).resolves.toEqual([]);
    await expect(client.listPolicyControls('a:b')).resolves.toEqual([]);
    await client.getFrameworkPosture('FW');
    const framework = { name: 'Example', description: '', controls: [] };
    await client.updateFramework('FW', { framework, baseRevision: 1 });
    await client.deleteFramework('FW', 2);
    const calls = fetch.mock.calls.map(([url, init]) => [
      init?.method,
      url.replace('http://test/api/security', ''),
    ]);
    expect(calls).toEqual([
      ['GET', '/frameworks'],
      ['GET', '/policies/a%3Ab/controls'],
      ['GET', '/frameworks/FW/posture'],
      ['PUT', '/frameworks/FW'],
      ['DELETE', '/frameworks/FW?baseRevision=2'],
    ]);
    const failing = setup(409, {
      error: { name: 'ConflictError', message: 'No' },
      response: { statusCode: 409 },
    });
    await expect(failing.client.deleteFramework('FW', 1)).rejects.toMatchObject(
      { statusCode: 409 },
    );
  });

  it('throws the error of the backend', async () => {
    const { client } = setup(403, {
      error: { name: 'NotAllowedError', message: 'No' },
      response: { statusCode: 403 },
    });
    await expect(
      client.getEntityPosture('resource:default/orders-db'),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

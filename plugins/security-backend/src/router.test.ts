import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  DefaultApiClient,
  PolicyContent,
} from '@beverts312/backstage-plugin-security-common';
import request from 'supertest';
import { securityPlugin } from './plugin';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const POLICIES = '/api/security/policies';

const content: PolicyContent = {
  name: 'Databases have backups',
  category: 'Resilience',
  severity: 'high',
  description: 'Every database has daily backups.',
  remediation: '',
  targets: [{ kind: 'Resource', type: 'database' }],
  aliases: ['CKV_133'],
};

async function start(
  allowed: string[] = ['security.policy.read', 'security.policy.manage'],
) {
  const events: Array<{ eventId: string; outcome: string; meta: object }> = [];
  const auditor = mockServices.auditor.mock({
    createEvent: jest.fn(async ({ eventId, meta }) => ({
      success: async (options?: { meta?: object }) => {
        events.push({
          eventId,
          outcome: 'success',
          meta: { ...meta, ...options?.meta },
        });
      },
      fail: async () => {
        events.push({ eventId, outcome: 'fail', meta: { ...meta } });
      },
    })),
  });
  const decide = jest.fn(
    async (requests: Array<{ permission: { name: string } }>) =>
      requests.map(r => ({
        result: allowed.includes(r.permission.name)
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      })),
  );
  const permissions = mockServices.permissions.mock({
    authorize: decide as any,
    authorizeConditional: decide as any,
  });
  const { server } = await startTestBackend({
    features: [
      securityPlugin,
      catalogServiceMock.factory(),
      auditor.factory,
      permissions.factory,
    ],
  });
  const as = (authorization: string) => ({
    get: (path: string) =>
      request(server).get(path).set('Authorization', authorization),
    post: (path: string, body: object) =>
      request(server).post(path).set('Authorization', authorization).send(body),
    put: (path: string, body: object) =>
      request(server).put(path).set('Authorization', authorization).send(body),
    delete: (path: string) =>
      request(server).delete(path).set('Authorization', authorization),
  });
  return {
    server,
    events,
    user: as(mockCredentials.user.header(ALICE)),
    service: as(mockCredentials.service.header()),
    nobody: as(mockCredentials.none.header()),
  };
}

describe('policy routes', () => {
  it('creates, edits, enables and lists a policy, and audits each change', async () => {
    const { user, events } = await start();
    const created = await user
      .post(POLICIES, { id: 'DB_01', policy: content })
      .expect(201);
    expect(created.body).toMatchObject({
      id: 'DB_01',
      state: 'draft',
      revision: 1,
      createdBy: ALICE,
    });

    await user
      .put(`${POLICIES}/DB_01`, {
        policy: { ...content, severity: 'critical' },
        baseRevision: 1,
        comment: 'After the incident',
      })
      .expect(200);
    const enabled = await user
      .post(`${POLICIES}/DB_01/state`, { state: 'enabled', baseRevision: 2 })
      .expect(200);
    expect(enabled.body).toMatchObject({ state: 'enabled', revision: 3 });

    const got = await user.get(`${POLICIES}/DB_01`).expect(200);
    expect(got.body).toEqual(enabled.body);
    const list = await user.get(POLICIES).expect(200);
    const { description, remediation, ...summary } = enabled.body;
    expect(list.body).toEqual({ items: [summary], totalCount: 1 });
    const revisions = await user
      .get(`${POLICIES}/DB_01/revisions?limit=2`)
      .expect(200);
    expect(revisions.body.totalCount).toBe(3);
    expect(revisions.body.items).toMatchObject([
      { revision: 3 },
      { revision: 2, authorRef: ALICE, comment: 'After the incident' },
    ]);

    expect(events).toEqual([
      {
        eventId: 'policy-create',
        outcome: 'success',
        meta: { policyId: 'DB_01', revision: 1 },
      },
      {
        eventId: 'policy-update',
        outcome: 'success',
        meta: { policyId: 'DB_01', baseRevision: 1, revision: 2 },
      },
      {
        eventId: 'policy-state-change',
        outcome: 'success',
        meta: {
          policyId: 'DB_01',
          baseRevision: 2,
          state: 'enabled',
          revision: 3,
        },
      },
    ]);
  });

  it('answers conflicts with 409, and audits them as failed', async () => {
    const { user, events } = await start();
    await user.post(POLICIES, { id: 'DB_01', policy: content }).expect(201);
    const taken = await user
      .post(POLICIES, { id: 'ckv_133', policy: { ...content, aliases: [] } })
      .expect(409);
    expect(taken.body.error).toMatchObject({
      name: 'ConflictError',
      message: "'ckv_133' is already an alias of policy 'DB_01'",
    });
    const change = { policy: { ...content, name: 'New' }, baseRevision: 1 };
    await user.put(`${POLICIES}/DB_01`, change).expect(200);
    await user.put(`${POLICIES}/DB_01`, change).expect(409);
    expect(events.map(e => e.outcome)).toEqual([
      'success',
      'fail',
      'success',
      'fail',
    ]);
  });

  it('answers 404 for a policy that does not exist', async () => {
    const { user } = await start();
    await user.get(`${POLICIES}/none`).expect(404);
    await user.get(`${POLICIES}/none/revisions`).expect(404);
    await user
      .put(`${POLICIES}/none`, { policy: content, baseRevision: 1 })
      .expect(404);
    await user
      .post(`${POLICIES}/none/state`, { state: 'enabled', baseRevision: 1 })
      .expect(404);
  });

  it('names what is wrong with a request', async () => {
    const { user, events } = await start();
    const bad = async (id: string, change: object) =>
      (
        await user
          .post(POLICIES, { id, policy: { ...content, ...change } })
          .expect(400)
      ).body.error.message;
    await expect(bad('a b', {})).resolves.toContain('id: Must start with');
    await expect(bad('A', { severity: 'warning' })).resolves.toContain(
      'severity',
    );
    await expect(bad('A', { aliases: ['x', 'X'] })).resolves.toContain(
      'policy.aliases.1: Is the same as another alias',
    );
    await user.get(`${POLICIES}?limit=501`).expect(400);
    await user.get(`${POLICIES}?state=unknown`).expect(400);
    expect(events).toEqual([]);
  });

  it('takes the longest texts, in any script', async () => {
    const { user } = await start();
    const long = '策'.repeat(20_000);
    const policy = { ...content, description: long, remediation: long };
    await user.post(POLICIES, { id: 'LONG', policy }).expect(201);
  });

  it('takes one or several values of a filter, also from the generated client', async () => {
    const { user, server } = await start();
    const severities = ['critical', 'high', 'low'] as const;
    for (const severity of severities) {
      const policy = { ...content, severity, aliases: [] };
      await user.post(POLICIES, { id: severity, policy }).expect(201);
    }
    const ids = async (query: string) =>
      (await user.get(`${POLICIES}?${query}`).expect(200)).body.items.map(
        (item: { id: string }) => item.id,
      );
    await expect(ids('severity=low')).resolves.toEqual(['low']);
    await expect(ids('severity=low&severity=high')).resolves.toEqual([
      'high',
      'low',
    ]);
    await expect(ids('category=A%20%26%20B')).resolves.toEqual([]);
    await expect(ids('limit=1&offset=1')).resolves.toEqual(['high']);

    const address = server.address();
    const port = typeof address === 'object' && address?.port;
    const client = new DefaultApiClient({
      discoveryApi: {
        getBaseUrl: async () => `http://localhost:${port}/api/security`,
      },
    });
    const response = await client.listPolicies(
      { query: { severity: ['critical', 'low'], category: ['Resilience'] } },
      { token: mockCredentials.user.token(ALICE) },
    );
    expect((await response.json()).items.map(item => item.id)).toEqual([
      'critical',
      'low',
    ]);

    // As the search backend does.
    const described = await client.listPolicies(
      { query: { withDescription: true } },
      { token: mockCredentials.service.token() },
    );
    for (const item of (await described.json()).items) {
      expect(item.description).toBe(content.description);
    }
  });

  describe('permissions', () => {
    const reads = [POLICIES, `${POLICIES}/A`, `${POLICIES}/A/revisions`];
    const change = { policy: content, baseRevision: 1 };

    it('lets those who may only read do nothing else', async () => {
      const { user, events } = await start(['security.policy.read']);
      await user.get(POLICIES).expect(200);
      await user.post(POLICIES, { id: 'A', policy: content }).expect(403);
      await user.put(`${POLICIES}/A`, change).expect(403);
      await user
        .post(`${POLICIES}/A/state`, { state: 'enabled', baseRevision: 1 })
        .expect(403);
      expect(events).toEqual([]);
    });

    it('needs permission and sign-in to read', async () => {
      const { user } = await start([]);
      const { nobody } = await start();
      for (const path of reads) {
        await user.get(path).expect(403);
        await nobody.get(path).expect(401);
      }
    });

    it('lets services read, but not make changes', async () => {
      const { service } = await start();
      await service.get(POLICIES).expect(200);
      await service.post(POLICIES, { id: 'A', policy: content }).expect(403);
      await service.put(`${POLICIES}/A`, change).expect(403);
    });
  });
});

describe('policy categories', () => {
  it('lists them for those who can read policies', async () => {
    const { user } = await start();
    await user.post(POLICIES, { id: 'DB_01', policy: content }).expect(201);
    const { body } = await user
      .get('/api/security/policy-categories')
      .expect(200);
    expect(body).toEqual({ items: ['Resilience'] });

    const other = await start([]);
    await other.user.get('/api/security/policy-categories').expect(403);
  });
});

describe('policy import', () => {
  const IMPORT = `${POLICIES}/import`;
  const bundleOf = (...policies: object[]) =>
    JSON.stringify({ version: 1, policies });

  it('previews, imports and audits a bundle', async () => {
    const { user, events } = await start();
    const bundle = bundleOf({ ...content, id: 'DB_01', state: 'enabled' });
    const preview = await user
      .post(IMPORT, { bundle, dryRun: true })
      .expect(200);
    expect(preview.body).toEqual({
      applied: false,
      summary: {
        create: 1,
        update: 0,
        unchanged: 0,
        kept: 0,
        retired: 0,
        conflict: 0,
      },
      policies: [
        { id: 'DB_01', name: content.name, action: 'create', changes: [] },
      ],
      frameworks: {
        summary: {
          create: 0,
          update: 0,
          unchanged: 0,
          kept: 0,
          retired: 0,
          conflict: 0,
        },
        items: [],
      },
      errors: [],
    });
    expect(events).toEqual([]);
    await user.get(`${POLICIES}/DB_01`).expect(404);

    const imported = await user.post(IMPORT, { bundle }).expect(200);
    expect(imported.body.applied).toBe(true);
    const created = await user.get(`${POLICIES}/DB_01`).expect(200);
    expect(created.body).toMatchObject({ state: 'enabled', createdBy: ALICE });
    expect(events).toMatchObject([
      {
        eventId: 'policy-import',
        outcome: 'success',
        meta: { policies: 1, applied: true, create: 1, errors: 0 },
      },
    ]);
  });

  it('saves nothing if one policy has an error', async () => {
    const { user } = await start();
    const { body } = await user
      .post(IMPORT, {
        bundle: bundleOf(
          { ...content, id: 'DB_01' },
          { ...content, id: 'DB_02', severity: 'warning', aliases: [] },
        ),
      })
      .expect(200);
    expect(body).toMatchObject({
      applied: false,
      summary: { create: 1 },
      errors: [{ position: 2, id: 'DB_02', field: 'severity' }],
    });
    await user.get(`${POLICIES}/DB_01`).expect(404);
  });

  it('imports frameworks, and takes decisions about them', async () => {
    const { user, events } = await start();
    const bundleWith = (name: string) =>
      JSON.stringify({
        version: 1,
        policies: [{ ...content, id: 'DB_01' }],
        frameworks: [
          { id: 'FW', name, controls: [{ id: '1', name: 'Backups' }] },
        ],
      });
    const first = await user
      .post(IMPORT, { bundle: bundleWith('One') })
      .expect(200);
    expect(first.body).toMatchObject({
      applied: true,
      frameworks: { summary: { create: 1 } },
    });
    expect(events[0].meta).toMatchObject({
      frameworks: 1,
      frameworksCreated: 1,
      frameworksUpdated: 0,
    });

    await user
      .put('/api/security/frameworks/FW', {
        framework: { name: 'Mine', description: '', controls: [] },
        baseRevision: 1,
      })
      .expect(200);
    const again = await user.post(IMPORT, { bundle: bundleWith('Two') });
    expect(again.body).toMatchObject({
      applied: false,
      frameworks: { items: [{ conflict: { revision: 2 } }] },
    });
    const kept = await user.post(IMPORT, {
      bundle: bundleWith('Two'),
      keepFrameworks: ['FW'],
    });
    expect(kept.body.applied).toBe(true);
    const overwritten = await user.post(IMPORT, {
      bundle: bundleWith('Two'),
      overwriteFrameworks: [{ id: 'FW', revision: 2 }],
    });
    expect(overwritten.body.applied).toBe(true);
    const got = await user.get('/api/security/frameworks/FW').expect(200);
    expect(got.body.name).toBe('Two');
  });

  it('takes bundles that are larger than other requests', async () => {
    const { user } = await start();
    const policies = Array.from({ length: 150 }, (_, i) => ({
      ...content,
      id: `P_${i}`,
      aliases: [],
      description: 'x'.repeat(10_000),
    }));
    const { body } = await user
      .post(IMPORT, { bundle: bundleOf(...policies) })
      .expect(200);
    expect(body.summary.create).toBe(150);
  });

  it('is only for users who manage policies', async () => {
    const bundle = bundleOf({ ...content, id: 'DB_01' });
    const reader = await start(['security.policy.read']);
    await reader.user.post(IMPORT, { bundle, dryRun: true }).expect(403);
    const admin = await start();
    await admin.service.post(IMPORT, { bundle }).expect(403);
    await admin.nobody.post(IMPORT, { bundle }).expect(401);
  });
});

describe('framework routes', () => {
  const FRAMEWORKS = '/api/security/frameworks';
  const framework = {
    name: 'Example',
    version: '1',
    description: '',
    controls: [
      { id: 'A.1', name: 'Backups', description: '', policies: ['ckv_133'] },
      { id: 'A.2', name: 'Offices', description: '', policies: [] },
    ],
  };
  const body = { id: 'FW', framework };

  it('creates, edits and deletes a framework, and audits each', async () => {
    const { user, events } = await start();
    await user.post(POLICIES, { id: 'DB_01', policy: content }).expect(201);
    const created = await user.post(FRAMEWORKS, body).expect(201);
    expect(created.body).toMatchObject({
      id: 'FW',
      revision: 1,
      createdBy: ALICE,
      controls: [
        { id: 'A.1', policies: [{ id: 'DB_01', state: 'draft' }] },
        { id: 'A.2', policies: [] },
      ],
    });
    await user.post(FRAMEWORKS, { ...body, id: 'fw' }).expect(409);

    const controls = await user.get(`${POLICIES}/DB_01/controls`).expect(200);
    expect(controls.body.items).toEqual([
      {
        frameworkId: 'FW',
        frameworkName: 'Example',
        frameworkVersion: '1',
        controlId: 'A.1',
        controlName: 'Backups',
      },
    ]);

    const change = {
      framework: { ...framework, name: 'New' },
      baseRevision: 1,
    };
    await user.put(`${FRAMEWORKS}/fw`, change).expect(200);
    await user.put(`${FRAMEWORKS}/fw`, change).expect(409);
    const list = await user.get(FRAMEWORKS).expect(200);
    expect(list.body.items).toMatchObject([
      { name: 'New', controlCount: 2, coveredCount: 0, revision: 2 },
    ]);

    await user.delete(`${FRAMEWORKS}/FW?baseRevision=1`).expect(409);
    await user.delete(`${FRAMEWORKS}/FW?baseRevision=2`).expect(204);
    await user.get(`${FRAMEWORKS}/FW`).expect(404);
    await user.get(`${POLICIES}/DB_01`).expect(200);
    expect(events.map(e => `${e.eventId} ${e.outcome}`)).toEqual([
      'policy-create success',
      'framework-create success',
      'framework-create fail',
      'framework-update success',
      'framework-update fail',
      'framework-delete fail',
      'framework-delete success',
    ]);
  });

  it('refuses what is not valid', async () => {
    const { user } = await start();
    const { status, body: unknown } = await user.post(FRAMEWORKS, body);
    expect(status).toBe(400);
    expect(unknown.error.message).toBe("There is no policy 'ckv_133'");
    const [, control] = framework.controls;
    const twice = { ...framework, controls: [control, control] };
    await user.post(FRAMEWORKS, { id: 'FW', framework: twice }).expect(400);
    await user.delete(`${FRAMEWORKS}/FW`).expect(400);
    const list = await user.get(FRAMEWORKS).expect(200);
    expect(list.body.items).toEqual([]);
  });

  it('takes a large framework', async () => {
    const { user } = await start();
    const controls = Array.from({ length: 2000 }, (_, i) => ({
      id: `C-${i}`,
      name: 'x'.repeat(200),
      description: '',
      policies: [],
    }));
    const { body: created } = await user
      .post(FRAMEWORKS, { id: 'BIG', framework: { ...framework, controls } })
      .expect(201);
    expect(created.controls).toHaveLength(2000);
  });

  it('shows definitions to readers, but only admins change them', async () => {
    const { user } = await start(['security.policy.read']);
    await user.get(FRAMEWORKS).expect(200);
    await user.get(`${FRAMEWORKS}/FW`).expect(404);
    await user.post(FRAMEWORKS, body).expect(403);
    await user
      .put(`${FRAMEWORKS}/FW`, { framework, baseRevision: 1 })
      .expect(403);
    await user.delete(`${FRAMEWORKS}/FW?baseRevision=1`).expect(403);
    // How they do needs the permission for findings.
    await user.get('/api/security/framework-postures').expect(403);
    await user.get(`${FRAMEWORKS}/FW/posture`).expect(403);

    const admin = await start();
    await admin.service.post(FRAMEWORKS, body).expect(403);
    await admin.nobody.get(FRAMEWORKS).expect(401);
    const other = await start([]);
    await other.user.get(FRAMEWORKS).expect(403);
    await other.user.get(`${FRAMEWORKS}/FW`).expect(403);
    await other.user.get(`${POLICIES}/DB_01/controls`).expect(403);
  });
});

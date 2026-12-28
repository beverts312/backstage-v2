import { authServiceFactory } from '@backstage/backend-defaults/auth';
import { httpAuthServiceFactory } from '@backstage/backend-defaults/httpAuth';
import { permissionsServiceFactory } from '@backstage/backend-defaults/permissions';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import { testEntity } from './catalog/testUtils';
import { securityPlugin } from './plugin';

jest.setTimeout(60_000);

const POLICIES = '/api/security/policies';
const REPORTS = '/api/security/reports';
const REPORT_ONLY = { permissionNames: ['security.report.create'] };

const catalog = catalogServiceMock.factory({
  entities: [
    testEntity('Resource', 'db', {}, { spec: { externalId: 'arn:db' } }),
    ...['a', 'b'].map(name =>
      testEntity(
        'Component',
        name,
        {},
        { annotations: { 'github.com/project-slug': 'acme/mono' } },
      ),
    ),
  ],
});

const report = (overrides: object = {}) => ({
  target: { externalId: 'arn:db' },
  scope: 'config',
  status: 'succeeded',
  completedAt: '2026-01-15T10:00:00Z',
  ...overrides,
});

describe('POST /reports', () => {
  async function start() {
    const events: object[] = [];
    const auditor = mockServices.auditor.mock({
      createEvent: jest.fn(async ({ eventId, meta }) => ({
        success: async (options?: { meta?: object }) => {
          events.push({ eventId, ...meta, ...options?.meta });
        },
        fail: async () => {
          events.push({ eventId, ...meta, failed: true });
        },
      })),
    });
    const { server } = await startTestBackend({
      features: [securityPlugin, catalog, auditor.factory],
    });
    const alice = mockCredentials.user.header();
    for (const [id, aliases] of [
      ['DB_01', ['CKV_1']],
      ['OLD', []],
    ] as const) {
      await request(server)
        .post(POLICIES)
        .set('Authorization', alice)
        .send({
          id,
          policy: {
            name: id,
            category: 'Test',
            severity: 'high',
            description: 'Test',
            remediation: '',
            targets: [{ kind: 'Resource' }],
            aliases,
          },
        })
        .expect(201);
    }
    await request(server)
      .post(`${POLICIES}/OLD/state`)
      .set('Authorization', alice)
      .send({ state: 'retired', baseRevision: 1 })
      .expect(200);
    events.length = 0;

    const send = (
      body: object,
      authorization = mockCredentials.service.header({
        onBehalfOf: mockCredentials.service('scanner', REPORT_ONLY),
        targetPluginId: 'security',
      }),
    ) =>
      request(server)
        .post(REPORTS)
        .set('Authorization', authorization)
        .send(body);
    return { events, send, server };
  }

  it('records results by policy ID or alias, and lists the others', async () => {
    const { events, send } = await start();
    const response = await send(
      report({
        policies: [
          { id: 'ckv_1', result: 'fail', message: 'Backups are off' },
          { id: 'NEW_RULE', result: 'fail', subject: 'a' },
          { id: 'NEW_RULE', result: 'fail', subject: 'b' },
          { id: 'OLD', result: 'pass' },
        ],
        vulnerabilities: [
          { id: 'CVE-2026-0001', severity: 'high', package: 'openssl' },
        ],
      }),
    ).expect(200);
    expect(response.body).toEqual({
      reportId: expect.any(String),
      entityRef: 'resource:default/db',
      source: 'scanner',
      outcome: 'recorded',
      findings: { opened: 2, reopened: 0, resolved: 0, unchanged: 0 },
      notRecorded: [
        { id: 'NEW_RULE', reason: 'unknown-policy' },
        { id: 'OLD', reason: 'retired-policy' },
      ],
    });
    expect(events).toEqual([
      expect.objectContaining({
        eventId: 'report-create',
        source: 'scanner',
        scope: 'config',
        entityRef: 'resource:default/db',
        outcome: 'recorded',
        opened: 2,
        notRecorded: 2,
      }),
    ]);

    const again = await send(report()).expect(200);
    expect(again.body).toMatchObject({ outcome: 'repeated' });
    expect(again.body).not.toHaveProperty('reportId');
  });

  it('says if the target matches no entity, or several', async () => {
    const { events, send } = await start();
    await send(report({ target: { externalId: 'arn:none' } })).expect(404);
    const { body } = await send(
      report({ target: { githubRepo: 'acme/mono' } }),
    ).expect(409);
    expect(body.error.message).toContain('matches 2 entities');
    expect(events).toEqual([
      expect.objectContaining({ failed: true }),
      expect.objectContaining({ failed: true }),
    ]);
  });

  it('names what is wrong with a report', async () => {
    const { send } = await start();
    const errorOf = async (change: object) =>
      (await send(report(change)).expect(400)).body.error.message;
    // The source is never in the body.
    await expect(errorOf({ source: 'other' })).resolves.toContain(
      'must NOT have additional properties',
    );
    await expect(errorOf({ status: 'failed' })).resolves.toContain(
      'error: A failed report must say why',
    );
    await expect(
      errorOf({ completedAt: '2999-01-01T00:00:00Z' }),
    ).resolves.toContain('completedAt is in the future');
    const aliases = ['CWE-1'];
    const bad = { id: 'x', severity: 'low', package: 'p', aliases };
    await expect(
      errorOf({ vulnerabilities: Array(12).fill(bad) }),
    ).resolves.toMatch(/vulnerabilities\.0\.aliases\.0: .*; and 2 more$/);
  });

  it('takes a report of several megabytes, but not more', async () => {
    const { send } = await start();
    const policies = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: 'DB_01',
        result: 'fail',
        subject: `${i}`,
        message: 'x'.repeat(2000),
      }));
    await send(report({ policies: policies(2000) })).expect(200);
    const { body } = await send(report({ policies: policies(6000) })).expect(
      400,
    );
    expect(body.error.message).toContain('too large');
  });

  it('refuses users and nobody', async () => {
    const { events, send } = await start();
    await send(report(), mockCredentials.user.header()).expect(403);
    await send(report(), mockCredentials.none.header()).expect(401);
    expect(events).toEqual([]);
  });

  it('takes only tokens for reports, and those for nothing else', async () => {
    const token = (name: string, plugin: string, permission?: string) => ({
      type: 'static',
      options: { token: `${name}-token-1234`, subject: name },
      accessRestrictions: [{ plugin, permission }],
    });
    const { server } = await startTestBackend({
      features: [
        securityPlugin,
        catalog,
        authServiceFactory,
        httpAuthServiceFactory,
        permissionsServiceFactory,
        mockServices.rootConfig.factory({
          data: {
            backend: {
              baseUrl: 'http://localhost',
              auth: {
                externalAccess: [
                  token('scanner', 'security', 'security.report.create'),
                  token('reader', 'security', 'security.policy.read'),
                  token('other', 'catalog'),
                ],
              },
            },
            permission: { enabled: true },
          },
        }),
      ],
    });
    const as = (name: string) => `Bearer ${name}-token-1234`;
    const send = (name: string, body: object) =>
      request(server).post(REPORTS).set('Authorization', as(name)).send(body);

    const { body } = await send('scanner', report()).expect(200);
    expect(body.source).toBe('scanner');
    await send('reader', report()).expect(403);
    await send('other', report()).expect(403);
    await send('unknown', report()).expect(401);
    await request(server)
      .get(POLICIES)
      .set('Authorization', as('scanner'))
      .expect(403);
  });
});

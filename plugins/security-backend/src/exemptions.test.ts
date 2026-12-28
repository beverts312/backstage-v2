import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  securityExemptionRequestPermission,
  securityFindingReadPermission,
} from '@beverts312/backstage-plugin-security-common';
import request from 'supertest';
import { testEntity } from './catalog/testUtils';
import {
  createSecurityEntityConditionalDecision,
  securityEntityConditions,
} from './permissions';
import { securityPlugin } from './plugin';

jest.setTimeout(60_000);

const EXEMPTIONS = '/api/security/exemptions';
const API = 'component:default/api';
const DB = 'resource:default/db';
const ALICE = 'user:default/alice';
const ADMIN = 'user:default/admin';
const DAY = 24 * 60 * 60 * 1000;

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();
const body = (more: object = {}) => ({
  entityRef: API,
  vulnerabilityId: 'CVE-2026-0001',
  reason: 'accepted-risk',
  comment: 'Not reachable from outside',
  endsAt: inDays(30),
  ...more,
});

/** Alice owns the component. The admin may do anything. */
async function start() {
  const events: Array<{ eventId: string; outcome: string; meta: object }> = [];
  const record =
    (eventId: string, meta: object | undefined, outcome: string) =>
    async (options?: { meta?: object }) => {
      events.push({ eventId, outcome, meta: { ...meta, ...options?.meta } });
    };
  const auditor = mockServices.auditor.mock({
    createEvent: jest.fn(async ({ eventId, meta }) => ({
      success: record(eventId, meta, 'success'),
      fail: async () => record(eventId, meta, 'fail')(),
    })),
  });
  const isAdmin = (credentials: any) =>
    credentials.principal.userEntityRef !== ALICE;
  const permissions = mockServices.permissions.mock({
    authorize: async (requests, options: any) =>
      requests.map(() => ({
        result: isAdmin(options.credentials)
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      })),
    authorizeConditional: async (requests, options: any) =>
      requests.map(({ permission }) =>
        isAdmin(options.credentials)
          ? { result: AuthorizeResult.ALLOW }
          : createSecurityEntityConditionalDecision(
              permission.name === securityFindingReadPermission.name
                ? securityFindingReadPermission
                : securityExemptionRequestPermission,
              securityEntityConditions.isEntityOwner({
                claims: ['group:default/dev'],
              }),
            ),
      ),
  });
  const { server } = await startTestBackend({
    features: [
      securityPlugin,
      auditor.factory,
      permissions.factory,
      catalogServiceMock.factory({
        entities: [
          testEntity('Component', 'api', { ownedBy: ['group:default/dev'] }),
          testEntity('Resource', 'db', { ownedBy: ['group:default/ops'] }),
        ],
      }),
    ],
  });
  for (const entityRef of [API, DB]) {
    await request(server)
      .post('/api/security/reports')
      .set('Authorization', mockCredentials.service.header())
      .send({
        target: { entityRef },
        scope: 'deps',
        status: 'succeeded',
        completedAt: '2026-01-15T10:00:00Z',
        vulnerabilities: [
          { id: 'CVE-2026-0001', severity: 'high', package: 'openssl' },
        ],
      })
      .expect(200);
  }
  events.length = 0;
  const as = (authorization: string) => ({
    get: (path: string) =>
      request(server).get(path).set('Authorization', authorization),
    post: (path: string, content: object) =>
      request(server)
        .post(path)
        .set('Authorization', authorization)
        .send(content),
  });
  return {
    events,
    alice: as(mockCredentials.user.header(ALICE)),
    admin: as(mockCredentials.user.header(ADMIN)),
    service: as(mockCredentials.service.header()),
    nobody: as(mockCredentials.none.header()),
  };
}

describe('exemption routes', () => {
  it('lets an owner request and an admin decide, and audits who and why', async () => {
    const { admin, alice, events } = await start();
    const endsAt = inDays(30);
    const { body: made } = await alice
      .post(EXEMPTIONS, body({ endsAt }))
      .expect(201);
    expect(made).toMatchObject({
      entityRef: API,
      vulnerability: { id: 'CVE-2026-0001' },
      state: 'requested',
      steps: [{ action: 'request', authorRef: ALICE }],
    });
    await alice.post(EXEMPTIONS, body()).expect(409);

    const decide = (decision: string, comment: string) =>
      admin.post(`${EXEMPTIONS}/${made.id}/decisions`, { decision, comment });
    const approved = await decide('approve', 'Agreed').expect(200);
    expect(approved.body.state).toBe('active');
    await decide('approve', 'Again').expect(409);
    const findings = await alice
      .get('/api/security/findings?exempt=true')
      .expect(200);
    expect(findings.body.items).toMatchObject([
      { entityRef: API, exemptUntil: endsAt },
    ]);
    await decide('revoke', 'A new attack').expect(200);
    const list = await alice.get(`${EXEMPTIONS}?state=revoked`).expect(200);
    expect(list.body.totalCount).toBe(1);

    const subject = { entityRef: API, vulnerabilityId: 'CVE-2026-0001' };
    expect(events).toMatchObject([
      {
        eventId: 'exemption-request',
        outcome: 'success',
        meta: {
          ...subject,
          exemptionId: made.id,
          reason: 'accepted-risk',
          comment: 'Not reachable from outside',
          endsAt,
        },
      },
      { eventId: 'exemption-request', outcome: 'fail' },
      {
        eventId: 'exemption-approve',
        outcome: 'success',
        meta: {
          ...subject,
          exemptionId: made.id,
          comment: 'Agreed',
          isOwnRequest: false,
        },
      },
      { eventId: 'exemption-approve', outcome: 'fail' },
      {
        eventId: 'exemption-revoke',
        outcome: 'success',
        meta: { ...subject, comment: 'A new attack' },
      },
    ]);
  });

  it('lets an admin approve their own request, and records that', async () => {
    const { admin, events } = await start();
    const { body: made } = await admin
      .post(EXEMPTIONS, body({ entityRef: DB }))
      .expect(201);
    await admin
      .post(`${EXEMPTIONS}/${made.id}/decisions`, {
        decision: 'approve',
        comment: 'There is only me',
      })
      .expect(200);
    expect(events[1].meta).toMatchObject({ isOwnRequest: true });
  });

  it('lets owners neither decide, nor see or request for others', async () => {
    const { admin, alice, events } = await start();
    const { body: made } = await admin
      .post(EXEMPTIONS, body({ entityRef: DB }))
      .expect(201);
    events.length = 0;
    await alice
      .post(`${EXEMPTIONS}/${made.id}/decisions`, {
        decision: 'approve',
        comment: 'Please',
      })
      .expect(403);
    const list = await alice.get(EXEMPTIONS).expect(200);
    expect(list.body).toEqual({ items: [], totalCount: 0 });

    // The same for an entity that doesn't exist.
    const hidden = await alice
      .post(EXEMPTIONS, body({ entityRef: DB }))
      .expect(403);
    const missing = await alice
      .post(EXEMPTIONS, body({ entityRef: 'resource:default/xx' }))
      .expect(403);
    expect(hidden.body.error.message.replace('/db', '/xx')).toBe(
      missing.body.error.message,
    );
    expect(events).toEqual([]);
  });

  it('is only for users, except to read', async () => {
    const { nobody, service } = await start();
    await service.get(EXEMPTIONS).expect(200);
    await service.post(EXEMPTIONS, body()).expect(403);
    await nobody.get(EXEMPTIONS).expect(401);
    await nobody.post(EXEMPTIONS, body()).expect(401);
    const decision = { decision: 'approve', comment: 'x' };
    await service.post(`${EXEMPTIONS}/x/decisions`, decision).expect(403);
  });

  it('names what is wrong with a request', async () => {
    const { admin } = await start();
    const problem = async (more: object) =>
      (await admin.post(EXEMPTIONS, body(more)).expect(400)).body.error.message;
    await expect(problem({ comment: '  ' })).resolves.toContain(
      'comment: Must not be blank',
    );
    await expect(problem({ policyId: 'A' })).resolves.toContain(
      'either a policyId or a vulnerabilityId',
    );
    await expect(problem({ reason: 'lazy' })).resolves.toContain('reason');
    await expect(problem({ endsAt: 'soon' })).resolves.toContain('endsAt');
    await expect(problem({ startsAt: inDays(40) })).resolves.toContain(
      'endsAt: Must be after startsAt',
    );
    await expect(problem({ endsAt: inDays(400) })).resolves.toContain(
      'at most 366 days',
    );
    await admin
      .post(EXEMPTIONS, body({ entityRef: 'resource:default/xx' }))
      .expect(404);
    await admin
      .post(`${EXEMPTIONS}/none/decisions`, {
        decision: 'approve',
        comment: 'x',
      })
      .expect(404);
    await admin.get(`${EXEMPTIONS}?state=open`).expect(400);
    await admin.get(`${EXEMPTIONS}?endsBefore=soon`).expect(400);
  });
});

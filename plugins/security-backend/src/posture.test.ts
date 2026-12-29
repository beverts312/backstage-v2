import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import request from 'supertest';
import { testEntity } from './catalog/testUtils';
import {
  createSecurityEntityConditionalDecision,
  securityEntityConditions,
} from './permissions';
import { securityPlugin } from './plugin';
import { securityFindingReadPermission } from '@beverts312/backstage-plugin-security-common';

jest.setTimeout(60_000);

const ROUTES = [
  '/overview',
  '/findings',
  '/entities/component/default/api/posture',
  '/applications/component/default/api/posture',
  '/entities',
  '/vulnerabilities',
  '/vulnerabilities/CVE-2026-0001',
  '/framework-postures',
  '/frameworks/FW/posture',
];

describe('posture routes', () => {
  async function start(result: 'ALLOW' | 'DENY' | 'OWNER') {
    const decision =
      result === 'OWNER'
        ? createSecurityEntityConditionalDecision(
            securityFindingReadPermission,
            securityEntityConditions.isEntityOwner({
              claims: ['group:default/dev'],
            }),
          )
        : { result: AuthorizeResult[result] as AuthorizeResult.ALLOW };
    const permissions = mockServices.permissions.mock({
      authorize: async requests =>
        requests.map(() => ({ result: AuthorizeResult.ALLOW })),
      authorizeConditional: async requests => requests.map(() => decision),
    });
    const { server } = await startTestBackend({
      features: [
        securityPlugin,
        permissions.factory,
        catalogServiceMock.factory({
          entities: [
            testEntity('Component', 'api', { ownedBy: ['group:default/dev'] }),
            testEntity('Resource', 'db', { ownedBy: ['group:default/ops'] }),
          ],
        }),
      ],
    });
    for (const name of ['component:default/api', 'resource:default/db']) {
      await request(server)
        .post('/api/security/reports')
        .set('Authorization', mockCredentials.service.header())
        .send({
          target: { entityRef: name },
          scope: 'deps',
          status: 'succeeded',
          completedAt: '2026-01-15T10:00:00Z',
          vulnerabilities: [
            { id: 'CVE-2026-0001', severity: 'high', package: 'openssl' },
          ],
        })
        .expect(200);
    }
    return (path: string, authorization = mockCredentials.user.header()) =>
      request(server)
        .get(`/api/security${path}`)
        .set('Authorization', authorization);
  }

  it('refuses everything without the permission', async () => {
    const get = await start('DENY');
    const statuses = [];
    for (const route of ROUTES) {
      statuses.push((await get(route)).status);
      statuses.push((await get(route, mockCredentials.none.header())).status);
    }
    expect(statuses).toEqual(ROUTES.flatMap(() => [403, 401]));
  });

  it('shows everything to those who may see everything', async () => {
    const get = await start('ALLOW');
    expect((await get('/findings').expect(200)).body.totalCount).toBe(2);
    const { body } = await get('/overview').expect(200);
    expect(body).toMatchObject({ isLimited: false, openFindings: { high: 2 } });
    const entity = await get(ROUTES[2]).expect(200);
    expect(entity.body.summary.vulnerabilities.high).toBe(1);
    const missing = await get('/entities/component/default/x/posture');
    expect(missing.status).toBe(404);
  });

  it('shows owners only what is theirs', async () => {
    const get = await start('OWNER');
    const { body } = await get('/findings').expect(200);
    expect(body.items).toEqual([
      expect.objectContaining({ entityRef: 'component:default/api' }),
    ]);
    const overview = await get('/overview').expect(200);
    expect(overview.body).toMatchObject({
      isLimited: true,
      openFindings: { high: 1 },
    });
    expect((await get(ROUTES[3])).status).toBe(200);
    const entities = await get('/entities').expect(200);
    expect(entities.body).toMatchObject({
      items: [{ entityRef: 'component:default/api' }],
      totalCount: 1,
    });

    const vulnerabilities = await get('/vulnerabilities').expect(200);
    expect(vulnerabilities.body.items).toEqual([
      expect.objectContaining({ id: 'CVE-2026-0001', entityCount: 1 }),
    ]);

    // Whether an entity exists isn't theirs to know either.
    const [hidden, missing] = [
      await get('/entities/resource/default/db/posture'),
      await get('/entities/resource/default/xx/posture'),
    ];
    expect([hidden.status, missing.status]).toEqual([403, 403]);
    expect(hidden.body.error.message.replace('/db', '/xx')).toBe(
      missing.body.error.message,
    );
  });

  it('checks the query', async () => {
    const get = await start('ALLOW');
    const query = async (text: string) => {
      const { status, body } = await get(`/findings?${text}`);
      return status === 200 ? body.totalCount : status;
    };
    await expect(query('severity=high&severity=low')).resolves.toBe(2);
    await expect(query('entityKind=Resource&sort=oldest')).resolves.toBe(1);
    await expect(query('firstSeenBefore=2026-01-01T00:00:00Z')).resolves.toBe(
      0,
    );
    await expect(query('firstSeenBefore=yesterday')).resolves.toBe(400);
    // Also without encoding, as someone would write it for curl.
    await expect(query('entityRef=component:default/api')).resolves.toBe(1);
    await expect(query('ownerRef=group:default/ops')).resolves.toBe(1);
    await expect(query('sort=other')).resolves.toBe(400);
    await expect(query('limit=501')).resolves.toBe(400);
    const entities = async (text: string) => {
      const response = await get(`/entities?${text}`);
      return response.status === 200
        ? response.body.totalCount
        : response.status;
    };
    await expect(entities('')).resolves.toBe(2);
    await expect(entities('kind=Resource')).resolves.toBe(1);
    await expect(entities('kind=System&kind=Component')).resolves.toBe(1);
    await expect(entities('ownerRef=group:default/ops')).resolves.toBe(1);
    await expect(entities('compliance=non-compliant')).resolves.toBe(0);
    await expect(entities('compliance=bad')).resolves.toBe(400);
    await expect(entities('kind=Group')).resolves.toBe(400);
    const vulnerabilities = async (text: string) => {
      const response = await get(`/vulnerabilities${text}`);
      return response.status === 200
        ? response.body.totalCount ?? response.body.id
        : response.status;
    };
    await expect(vulnerabilities('?severity=high&q=ssl')).resolves.toBe(1);
    await expect(vulnerabilities('?severity=low')).resolves.toBe(0);
    await expect(vulnerabilities('?exempt=true')).resolves.toBe(0);
    await expect(vulnerabilities('?severity=bad')).resolves.toBe(400);
    await expect(vulnerabilities('/cve-2026-0001')).resolves.toBe(
      'CVE-2026-0001',
    );
    await expect(vulnerabilities('/CVE-2026-0009')).resolves.toBe(404);
    const { status } = await get('/applications/resource/default/db/posture');
    expect(status).toBe(400);
  });
});

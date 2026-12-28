import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  securityFindingReadPermission,
  securityPermissions,
} from '@beverts312/backstage-plugin-security-common';
import request from 'supertest';
import { applyDatabaseMigrations } from './database/migrations';
import { securityPlugin } from './plugin';

jest.setTimeout(60_000);

const API = 'component:default/payments-api';

describe('securityPlugin', () => {
  const databases = TestDatabases.create({ ids: ['SQLITE_3'] });

  async function start() {
    const knex = await databases.init('SQLITE_3');
    await applyDatabaseMigrations(knex);
    const { server } = await startTestBackend({
      features: [
        securityPlugin,
        catalogServiceMock.factory(),
        mockServices.database.factory({ knex }),
      ],
    });
    return { knex, server };
  }

  it('has a health check that needs no sign-in', async () => {
    const { server } = await start();
    const response = await request(server)
      .get('/api/security/health')
      .set('Authorization', mockCredentials.none.header());
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('tells the permission backend about its permissions and rule', async () => {
    const { server } = await start();
    const { body } = await request(server).get(
      '/api/security/.well-known/backstage/permissions/metadata',
    );
    expect(body.permissions.map((p: { name: string }) => p.name)).toEqual(
      securityPermissions.map(p => p.name),
    );
    expect(body.rules).toEqual([
      expect.objectContaining({
        name: 'IS_ENTITY_OWNER',
        resourceType: 'security-entity',
      }),
    ]);
  });

  it('applies the owner rule to entities in the database, and denies unknown ones', async () => {
    const { knex, server } = await start();
    await knex('security_entities').insert({ entity_ref: API });
    await knex('security_entity_owners').insert({
      entity_ref: API,
      owner_ref: 'group:default/sre',
    });
    const item = (id: string, resourceRef: string, claims: string[]) => ({
      id,
      resourceRef,
      resourceType: 'security-entity',
      permission: securityFindingReadPermission,
      conditions: {
        resourceType: 'security-entity',
        rule: 'IS_ENTITY_OWNER',
        params: { claims },
      },
    });

    const response = await request(server)
      .post('/api/security/.well-known/backstage/permissions/apply-conditions')
      .set('Authorization', mockCredentials.service.header())
      .send({
        items: [
          item('owner', API, ['group:default/sre']),
          item('other', API, ['user:default/bob']),
          item('unknown', 'component:default/unknown', ['group:default/sre']),
        ],
      });
    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([
      { id: 'owner', result: 'ALLOW' },
      { id: 'other', result: 'DENY' },
      { id: 'unknown', result: 'DENY' },
    ]);
  });
});

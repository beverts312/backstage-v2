import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { InputError } from '@backstage/errors';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  TemporalClientService,
  TemporalNamespace,
  temporalClientServiceRef,
} from '@beverts312/backstage-plugin-temporal-node';
import request from 'supertest';
import { temporalPlugin } from './plugin';

const NAMESPACES: TemporalNamespace[] = [
  {
    name: 'default',
    connection: 'local',
    state: 'registered',
    description: 'For everything',
    retentionSeconds: 86400,
    uiUrl: 'http://localhost:8233/namespaces/default/workflows',
  },
  { name: 'gone', connection: 'local', error: 'not-found' },
  { name: 'payments', connection: 'down', error: 'unavailable' },
];

describe('temporalPlugin', () => {
  const temporal: jest.Mocked<TemporalClientService> = {
    getClient: jest.fn(),
    getUiUrl: jest.fn(),
    getScheduleUiUrl: jest.fn(),
    listNamespaces: jest.fn(),
    getNamespace: jest.fn(),
  };
  beforeEach(() => {
    jest.resetAllMocks();
    temporal.listNamespaces.mockResolvedValue({
      connections: [{ name: 'local' }, { name: 'down', error: 'unavailable' }],
      namespaces: NAMESPACES,
    });
    temporal.getNamespace.mockImplementation(async name => {
      const found = NAMESPACES.find(n => n.name === name);
      if (!found) {
        throw new InputError(`'${name}' is not configured`);
      }
      return found;
    });
  });

  async function start(allowed: string[] = ['temporal.namespace.read']) {
    const { server } = await startTestBackend({
      features: [
        temporalPlugin,
        mockServices.permissions.mock({
          authorize: async (requests: AuthorizePermissionRequest[]) =>
            requests.map(({ permission }) => ({
              result: allowed.includes(permission.name)
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
            })) as any,
        }).factory,
        createServiceFactory({
          service: temporalClientServiceRef,
          deps: {},
          factory: () => temporal,
        }),
      ],
    });
    return request(server);
  }

  it('is healthy without a sign-in, and does not use Temporal to start', async () => {
    const app = await start();
    const { body } = await app
      .get('/api/temporal/health')
      .set('Authorization', mockCredentials.none.header());
    expect(body).toEqual({ status: 'ok' });
    expect(temporal.getClient).not.toHaveBeenCalled();
    expect(temporal.listNamespaces).not.toHaveBeenCalled();
  });

  it('lists namespaces, also when a cluster is down', async () => {
    const app = await start();
    const { status, body } = await app.get('/api/temporal/namespaces');
    expect(status).toBe(200);
    expect(body).toEqual({
      connections: [{ name: 'local' }, { name: 'down', error: 'unavailable' }],
      items: NAMESPACES,
    });
  });

  it('gets a namespace', async () => {
    const app = await start();
    const { status, body } = await app.get('/api/temporal/namespaces/default');
    expect(status).toBe(200);
    expect(body).toEqual(NAMESPACES[0]);
  });

  it.each([
    ['is not configured', 'other', 400],
    ['its cluster does not have', 'gone', 404],
    ['is on a cluster that is down', 'payments', 503],
  ])('refuses a namespace that %s', async (_, name, status) => {
    const app = await start();
    const response = await app.get(`/api/temporal/namespaces/${name}`);
    expect(response.status).toBe(status);
  });

  it.each(['/namespaces', '/namespaces/default'])(
    'needs a sign-in and the permission for %s',
    async path => {
      const app = await start(['temporal.workflow.read']);
      const url = `/api/temporal${path}`;
      const none = mockCredentials.none.header();
      expect((await app.get(url).set('Authorization', none)).status).toBe(401);
      expect((await app.get(url)).status).toBe(403);
      expect(temporal.listNamespaces).not.toHaveBeenCalled();
      expect(temporal.getNamespace).not.toHaveBeenCalled();
    },
  );
});

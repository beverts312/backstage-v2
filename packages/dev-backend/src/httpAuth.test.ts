import {
  createBackendPlugin,
  coreServices,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  startTestBackend,
} from '@backstage/backend-test-utils';
import Router from 'express-promise-router';
import request from 'supertest';
import { devHttpAuthServiceFactory, onBehalfOf } from './httpAuth';

const bearer = (payload: object) =>
  `Bearer mock-service-token:${JSON.stringify(payload)}`;

describe('onBehalfOf', () => {
  it('keeps the calling plugin as the actor', () => {
    expect(
      onBehalfOf(
        bearer({
          sub: 'plugin:glossary',
          target: 'permission',
          obo: 'user:default/bob',
        }),
        'permission',
      ),
    ).toEqual({
      $$type: '@backstage/BackstageCredentials',
      principal: {
        type: 'user',
        userEntityRef: 'user:default/bob',
        actor: { type: 'service', subject: 'plugin:glossary' },
      },
    });
  });

  it('leaves other tokens to the mock', () => {
    expect(onBehalfOf(undefined, 'permission')).toBeUndefined();
    expect(
      onBehalfOf(
        'Bearer mock-user-token:{"sub":"user:default/bob"}',
        'permission',
      ),
    ).toBeUndefined();
    expect(
      onBehalfOf(bearer({ sub: 'plugin:search' }), 'permission'),
    ).toBeUndefined();
  });

  it('refuses a token for another plugin', () => {
    expect(() =>
      onBehalfOf(
        bearer({
          sub: 'plugin:glossary',
          target: 'catalog',
          obo: 'user:default/bob',
        }),
        'permission',
      ),
    ).toThrow(/expected 'permission'/);
  });
});

describe('devHttpAuthServiceFactory', () => {
  it('gives a cookie for all routes', async () => {
    const { server } = await startTestBackend({
      features: [
        devHttpAuthServiceFactory,
        createBackendPlugin({
          pluginId: 'example',
          register(env) {
            env.registerInit({
              deps: {
                http: coreServices.httpRouter,
                httpAuth: coreServices.httpAuth,
              },
              async init({ http, httpAuth }) {
                const router = Router();
                router.get('/cookie', async (_req, res) => {
                  await httpAuth.issueUserCookie(res);
                  res.end();
                });
                http.use(router);
              },
            });
          },
        }),
      ],
    });
    const { headers } = await request(server)
      .get('/api/example/cookie')
      .set('Authorization', mockCredentials.user.header('user:default/bob'));
    expect(headers['set-cookie']).toEqual([
      `${mockCredentials.limitedUser.cookie('user:default/bob')}; Path=/`,
    ]);
  });
});

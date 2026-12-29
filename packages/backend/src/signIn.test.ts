import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import authBackend from '@backstage/plugin-auth-backend';
import { googleSignInResolvers } from '@backstage/plugin-auth-backend-module-google-provider';
import {
  authProvidersExtensionPoint,
  commonSignInResolvers,
  createOAuthAuthenticator,
  createOAuthProviderFactory,
} from '@backstage/plugin-auth-node';
import catalogBackend from '@backstage/plugin-catalog-backend';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import contactsModule from '@beverts312/backstage-plugin-catalog-backend-module-contacts';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';

const DOMAIN = 'example.com';

/** The `auth` that the app really has, with the domain filled in. */
function readAuthConfig(file: string) {
  const text = readFileSync(resolve(__dirname, '../../..', file), 'utf8');
  return parse(text.replaceAll('${AUTH_GOOGLE_ALLOWED_DOMAIN}', DOMAIN)).auth;
}

/** Google, except that the session cookie says who someone is. */
const fakeGoogle = createOAuthAuthenticator({
  defaultProfileTransform: async (result: any) => ({
    profile: { email: result.fullProfile.emails[0].value },
  }),
  initialize: () => undefined,
  start: async () => {
    throw new Error('Not used');
  },
  authenticate: async () => {
    throw new Error('Not used');
  },
  refresh: async ({ refreshToken: email }) => ({
    fullProfile: { emails: [{ value: email }] } as any,
    session: {
      accessToken: 'token',
      tokenType: 'bearer',
      scope: '',
      expiresInSeconds: 60,
    },
  }),
});

const fakeGoogleModule = createBackendModule({
  pluginId: 'auth',
  moduleId: 'fake-google-provider',
  register(reg) {
    reg.registerInit({
      deps: { providers: authProvidersExtensionPoint },
      async init({ providers }) {
        providers.registerProvider({
          providerId: 'google',
          factory: createOAuthProviderFactory({
            authenticator: fakeGoogle as any,
            signInResolverFactories: {
              ...(googleSignInResolvers as any),
              ...commonSignInResolvers,
            },
          }),
        });
      },
    });
  },
});

/** A user with everything that a sign-in resolver could look for. */
const user = (name: string, namespace: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: {
    name,
    namespace,
    annotations: {
      'backstage.io/managed-by-location': 'test:x',
      'backstage.io/managed-by-origin-location': 'test:x',
      'google.com/email': `${name}@${DOMAIN}`,
    },
  },
  spec: {
    profile: { displayName: name, email: `${name}@${DOMAIN}` },
    memberOf: [],
  },
});

const usersModule = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'test-users',
  register(reg) {
    reg.registerInit({
      deps: { catalog: catalogProcessingExtensionPoint },
      async init({ catalog }) {
        catalog.addEntityProvider({
          getProviderName: () => 'test',
          connect: connection =>
            connection.applyMutation({
              type: 'full',
              entities: [user('alex', 'default'), user('jane', 'contacts')].map(
                entity => ({ entity, locationKey: 'test' }),
              ),
            }),
        });
      },
    });
  },
});

describe.each(['app-config.yaml', 'app-config.production.yaml'])(
  'sign-in with %s',
  file => {
    it('lets users in, and refuses contacts', async () => {
      const auth = readAuthConfig(file);
      const env = auth.environment;
      expect(Object.keys(auth.providers)).toEqual(['google']);

      const { server } = await startTestBackend({
        features: [
          mockServices.rootConfig.factory({
            data: {
              app: { baseUrl: 'http://localhost:3000' },
              backend: { baseUrl: 'http://localhost:7007' },
              auth,
            },
          }),
          authBackend,
          fakeGoogleModule,
          catalogBackend,
          contactsModule,
          usersModule,
        ],
      });
      const signIn = (email: string) =>
        request(server)
          .get(`/api/auth/google/refresh?env=${env}`)
          .set('X-Requested-With', 'XMLHttpRequest')
          .set('Cookie', `google-refresh-token=${encodeURIComponent(email)}`);

      const deadline = Date.now() + 20_000;
      const isLoaded = async () =>
        (await request(server).get('/api/catalog/entities')).body.length === 2;
      while (!(await isLoaded()) && Date.now() < deadline) {
        await new Promise(done => setTimeout(done, 100));
      }
      expect(await isLoaded()).toBe(true);

      const allowed = await signIn(`alex@${DOMAIN}`);
      expect(allowed.body.backstageIdentity?.identity.userEntityRef).toBe(
        'user:default/alex',
      );
      const refused = await signIn(`jane@${DOMAIN}`);
      expect(refused.status).toBe(401);
      expect(refused.body.error.cause?.message ?? refused.text).toMatch(
        /unable to resolve user identity/,
      );
    }, 40_000);
  },
);

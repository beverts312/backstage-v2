import {
  actionsRegistryServiceFactory,
  actionsServiceFactory,
} from '@backstage/backend-defaults/alpha';
import { authServiceFactory } from '@backstage/backend-defaults/auth';
import { httpAuthServiceFactory } from '@backstage/backend-defaults/httpAuth';
import { userInfoServiceFactory } from '@backstage/backend-defaults/userInfo';
import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import authBackend from '@backstage/plugin-auth-backend';
import {
  authProvidersExtensionPoint,
  createProxyAuthenticator,
  createProxyAuthProviderFactory,
} from '@backstage/plugin-auth-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import mcpActionsBackend from '@backstage/plugin-mcp-actions-backend';
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import { parse } from 'yaml';

// Clients on hosts that match a pattern are looked up, to refuse private addresses.
jest.mock('node:dns/promises', () => ({
  ...jest.requireActual('node:dns/promises'),
  lookup: async () => [{ address: '8.8.8.8', family: 4 }],
}));

const CLAUDE_CODE = 'https://claude.ai/oauth/claude-code-client-metadata';
const VS_CODE = 'https://vscode.dev/oauth/client-metadata.json';
const LOOPBACK = 'http://localhost:54321/callback';
const HOSTED = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'a-code-verifier-that-is-long-enough-for-pkce-0123456789';

/** The setting that the app really has. */
function readSetting(file: string) {
  const text = readFileSync(resolve(__dirname, '../../..', file), 'utf8');
  return parse(text).auth.clientIdMetadataDocuments;
}

/** Signs in whoever the request says, with real tokens. */
const testAuthProvider = createBackendModule({
  pluginId: 'auth',
  moduleId: 'test-provider',
  register(reg) {
    reg.registerInit({
      deps: { providers: authProvidersExtensionPoint },
      async init({ providers }) {
        providers.registerProvider({
          providerId: 'test',
          factory: createProxyAuthProviderFactory({
            authenticator: createProxyAuthenticator({
              defaultProfileTransform: async () => ({ profile: {} }),
              initialize() {},
              async authenticate({ req }) {
                return { result: { user: String(req.headers['x-user']) } };
              },
            }),
            signInResolver: async ({ result }, ctx) => {
              const sub = `user:default/${result.user}`;
              return ctx.issueToken({ claims: { sub, ent: [sub] } });
            },
          }),
        });
      },
    });
  },
});

const user = (name: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name, namespace: 'default' },
  spec: { memberOf: [] },
});

// The real config, sign-in and tokens, so that a change of the defaults or of how
// patterns match in a new version of Backstage is noticed.
describe('signing in MCP clients', () => {
  let backend: Awaited<ReturnType<typeof startTestBackend>>;
  const realFetch = global.fetch;

  const start = async (file: string) => {
    backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            app: { baseUrl: 'http://localhost:3000' },
            backend: { actions: { pluginSources: ['auth'] } },
            auth: {
              providers: { test: {} },
              clientIdMetadataDocuments: readSetting(file),
            },
          },
        }),
        authServiceFactory,
        httpAuthServiceFactory,
        userInfoServiceFactory,
        actionsRegistryServiceFactory,
        actionsServiceFactory,
        catalogServiceMock.factory({ entities: [user('alex'), user('sam')] }),
        authBackend,
        testAuthProvider,
        mcpActionsBackend,
      ],
    });
  };

  const authorize = (clientId: string, redirectUri: string) =>
    request(backend.server)
      .get('/api/auth/v1/authorize')
      .query({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid',
        state: 'some-state',
        code_challenge: createHash('sha256')
          .update(VERIFIER)
          .digest('base64url'),
        code_challenge_method: 'S256',
      });

  beforeAll(() => {
    // Every client says that both redirect addresses are its own, so that only the
    // config can refuse one.
    global.fetch = (async (input: any, init?: any) => {
      const url = String(input?.url ?? input);
      if (![CLAUDE_CODE, VS_CODE].includes(url)) {
        return realFetch(input, init);
      }
      return new Response(
        JSON.stringify({
          client_id: url,
          client_name: 'Test client',
          redirect_uris: ['http://localhost/callback', HOSTED],
          token_endpoint_auth_method: 'none',
        }),
      );
    }) as typeof fetch;
  });

  afterEach(async () => {
    await backend?.stop();
  });

  afterAll(() => {
    global.fetch = realFetch;
  });

  it.each(['alex', 'sam'])(
    'lets Claude Code act as %s on production',
    async name => {
      await start('app-config.production.yaml');

      const started = await authorize(CLAUDE_CODE, LOOPBACK).expect(302);
      const sessionId = started.headers.location.split('/').pop();
      const signIn = await request(backend.server)
        .get('/api/auth/test/refresh')
        .set('x-user', name)
        .expect(200);
      const approved = await request(backend.server)
        .post(`/api/auth/v1/sessions/${sessionId}/approve`)
        .set('Authorization', `Bearer ${signIn.body.backstageIdentity.token}`)
        .expect(200);
      const redirect = new URL(approved.body.redirectUrl);
      expect(redirect.origin + redirect.pathname).toBe(LOOPBACK);
      const token = await request(backend.server)
        .post('/api/auth/v1/token')
        .send({
          grant_type: 'authorization_code',
          client_id: CLAUDE_CODE,
          code: redirect.searchParams.get('code'),
          redirect_uri: LOOPBACK,
          code_verifier: VERIFIER,
        })
        .expect(200);

      const answer = await request(backend.server)
        .post('/api/mcp-actions/v1')
        .set('Authorization', `Bearer ${token.body.access_token}`)
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'auth.who-am-i', arguments: {} },
        })
        .expect(200);
      expect(answer.text).toContain(`user:default/${name}`);
    },
    30_000,
  );

  it('refuses other clients and redirect addresses on production', async () => {
    await start('app-config.production.yaml');

    const client = await authorize(VS_CODE, LOOPBACK);
    expect(client.status).toBe(400);
    expect(client.text).toContain('Invalid client_id');

    const redirect = await authorize(CLAUDE_CODE, HOSTED);
    expect(redirect.status).toBe(400);
    expect(redirect.text).toContain('Invalid redirect_uri');
  }, 30_000);

  it('is off in development', async () => {
    await start('app-config.yaml');
    const { status } = await authorize(CLAUDE_CODE, LOOPBACK);
    expect(status).toBe(404);
  }, 30_000);
});

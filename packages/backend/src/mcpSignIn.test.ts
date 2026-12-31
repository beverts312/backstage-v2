import {
  actionsRegistryServiceFactory,
  actionsServiceFactory,
} from '@backstage/backend-defaults/alpha';
import { authServiceFactory } from '@backstage/backend-defaults/auth';
import { databaseServiceFactory } from '@backstage/backend-defaults/database';
import { httpAuthServiceFactory } from '@backstage/backend-defaults/httpAuth';
import { userInfoServiceFactory } from '@backstage/backend-defaults/userInfo';
import {
  createBackendModule,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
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
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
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

/** Has one action that only reads, and one that changes something. */
const lampPlugin = createBackendPlugin({
  pluginId: 'lamp',
  register(reg) {
    reg.registerInit({
      deps: { actions: actionsRegistryServiceRef },
      async init({ actions }) {
        for (const name of ['get-state', 'set-state']) {
          actions.register({
            name,
            title: name,
            description: name,
            schema: {
              input: z => z.object({}),
              output: z => z.object({ done: z.string() }),
            },
            action: async () => ({ output: { done: `did ${name}` } }),
          });
        }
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
  let dir: string;

  const start = async (
    file: string,
    options: { filter?: object; enabled?: boolean } = {},
  ) => {
    const setting = readSetting(file);
    backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            app: { baseUrl: 'http://localhost:3000' },
            backend: {
              actions: {
                pluginSources: ['auth', 'lamp'],
                ...(options.filter ? { filter: options.filter } : {}),
              },
              // On disk, to be there after a restart.
              database: {
                client: 'better-sqlite3',
                connection: { directory: dir },
              },
            },
            auth: {
              providers: { test: {} },
              clientIdMetadataDocuments: {
                ...setting,
                enabled: options.enabled ?? setting.enabled,
              },
            },
          },
        }),
        authServiceFactory,
        databaseServiceFactory,
        httpAuthServiceFactory,
        userInfoServiceFactory,
        actionsRegistryServiceFactory,
        actionsServiceFactory,
        catalogServiceMock.factory({ entities: [user('alex'), user('sam')] }),
        authBackend,
        testAuthProvider,
        mcpActionsBackend,
        lampPlugin,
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

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mcp-sign-in-'));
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
    rmSync(dir, { recursive: true, force: true });
  });

  afterAll(() => {
    global.fetch = realFetch;
  });

  /** Goes through the whole sign-in, and returns the access token of the client. */
  const connect = async (name: string): Promise<string> => {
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
    const { body } = await request(backend.server)
      .post('/api/auth/v1/token')
      .send({
        grant_type: 'authorization_code',
        client_id: CLAUDE_CODE,
        code: redirect.searchParams.get('code'),
        redirect_uri: LOOPBACK,
        code_verifier: VERIFIER,
      })
      .expect(200);
    return body.access_token;
  };

  const mcp = (token: string, method: string, params: object = {}) =>
    request(backend.server)
      .post('/api/mcp-actions/v1')
      .set('Authorization', `Bearer ${token}`)
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method, params });

  const callTool = (token: string, name: string) =>
    mcp(token, 'tools/call', { name, arguments: {} });

  it.each(['alex', 'sam'])(
    'lets Claude Code act as %s on production',
    async name => {
      await start('app-config.production.yaml');
      const answer = await callTool(await connect(name), 'auth.who-am-i');
      expect(answer.status).toBe(200);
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

  it.each([
    ['without a filter', undefined, true],
    ['with it excluded', { exclude: [{ id: 'lamp:set-state' }] }, false],
  ])(
    'offers an action %s',
    async (_, filter, offered) => {
      await start('app-config.production.yaml', { filter });
      const token = await connect('alex');

      const { text } = await mcp(token, 'tools/list');
      expect(text).toContain('lamp.get-state');
      expect(text.includes('lamp.set-state')).toBe(offered);

      const called = await callTool(token, 'lamp.set-state');
      expect(called.text.includes('did set-state')).toBe(offered);

      // Also not around the MCP server, with the token that the client has.
      const direct = await request(backend.server)
        .post('/api/lamp/.backstage/actions/v1/actions/lamp:set-state/invoke')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(direct.status).toBe(offered ? 200 : 404);
    },
    30_000,
  );

  // What docs/deployment.md says to do. The first two are not enough.
  it('ends access only when the signing keys are gone', async () => {
    const works = async (token: string) =>
      (await callTool(token, 'auth.who-am-i')).status;
    await start('app-config.production.yaml');
    const token = await connect('alex');

    await request(backend.server)
      .post('/api/auth/v1/revoke')
      .send({ token, client_id: CLAUDE_CODE })
      .expect(200);
    expect(await works(token)).toBe(200);

    await backend.stop();
    await start('app-config.production.yaml', { enabled: false });
    await authorize(CLAUDE_CODE, LOOPBACK).expect(404);
    expect(await works(token)).toBe(200);

    await backend.stop();
    const db = new DatabaseSync(join(dir, 'auth.sqlite'));
    expect(Number(db.prepare('DELETE FROM signing_keys').run().changes)).toBe(
      1,
    );
    db.close();
    await start('app-config.production.yaml', { enabled: false });
    expect(await works(token)).toBe(401);
  }, 60_000);
});

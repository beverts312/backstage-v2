import { authServiceFactory } from '@backstage/backend-defaults/auth';
import { httpAuthServiceFactory } from '@backstage/backend-defaults/httpAuth';
import { permissionsServiceFactory } from '@backstage/backend-defaults/permissions';
import { userInfoServiceFactory } from '@backstage/backend-defaults/userInfo';
import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import authBackend from '@backstage/plugin-auth-backend';
import {
  authProvidersExtensionPoint,
  createProxyAuthenticator,
  createProxyAuthProviderFactory,
} from '@backstage/plugin-auth-node';
import catalogBackend from '@backstage/plugin-catalog-backend';
import permissionBackend from '@backstage/plugin-permission-backend';
import catalogMediaModule from '@beverts312/backstage-plugin-catalog-backend-module-media';
import mediaBackend from '@beverts312/backstage-plugin-media-backend';
import appPolicy from '@internal/backstage-plugin-permission-backend-module-app-policy';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';

const FAMILY = 'group:default/family';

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
              const groups = result.user === 'member' ? [FAMILY] : [];
              return ctx.issueToken({ claims: { sub, ent: [sub, ...groups] } });
            },
          }),
        });
      },
    });
  },
});

const asset = (name: string, access?: object) =>
  JSON.stringify({
    apiVersion: 'media.beverts312.io/v1alpha1',
    kind: 'MediaAsset',
    metadata: { name },
    spec: {
      type: 'video',
      owner: 'user:default/owner',
      files: [
        {
          role: 'original',
          store: 'nas',
          path: `${name}.mp4`,
          mimeType: 'video/mp4',
        },
      ],
      ...(access ? { access } : {}),
    },
  });

// Real sign-in, tokens, catalog and policy, as a mock could miss that the cookie
// has less in it than a token.
describe('loading the files of media assets', () => {
  let dir: string;
  let backend: Awaited<ReturnType<typeof startTestBackend>>;
  const cookies = new Map<string, string>();
  const users = ['stranger', 'member', 'owner', 'media-admin'];

  const get = (user: string, name: string) =>
    request(backend.server)
      .get(`/api/media/assets/default/${name}/files/0`)
      .set('Cookie', cookies.get(user) ?? '');

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'media-access-'));
    mkdirSync(join(dir, 'store'));
    for (const name of ['open', 'restricted']) {
      writeFileSync(join(dir, 'store', `${name}.mp4`), `the ${name} film`);
    }
    const target = join(dir, 'assets.yaml');
    writeFileSync(
      target,
      [asset('open'), asset('restricted', { readers: [FAMILY] })].join(
        '\n---\n',
      ),
    );
    backend = await startTestBackend({
      features: [
        mockServices.rootConfig.factory({
          data: {
            app: { baseUrl: 'http://localhost' },
            auth: { providers: { test: {} } },
            permission: { enabled: true },
            catalog: {
              rules: [{ allow: ['MediaAsset'] }],
              locations: [{ type: 'file', target }],
            },
            media: {
              admins: ['user:default/media-admin'],
              stores: [{ name: 'nas', type: 'file', root: join(dir, 'store') }],
            },
          },
        }),
        authServiceFactory,
        httpAuthServiceFactory,
        userInfoServiceFactory,
        permissionsServiceFactory,
        authBackend,
        testAuthProvider,
        permissionBackend,
        appPolicy,
        catalogBackend,
        catalogMediaModule,
        mediaBackend,
      ],
    });
    for (const user of users) {
      const signIn = await request(backend.server)
        .get('/api/auth/test/refresh')
        .set('x-user', user)
        .expect(200);
      // As the browser gets it, before it loads any file.
      const { headers } = await request(backend.server)
        .get('/api/media/.backstage/auth/v1/cookie')
        .set('Authorization', `Bearer ${signIn.body.backstageIdentity.token}`)
        .expect(200);
      cookies.set(user, headers['set-cookie'][0].split(';')[0]);
    }
    const deadline = Date.now() + 20_000;
    while ((await get('owner', 'restricted')).status !== 200) {
      if (Date.now() > deadline) {
        throw new Error('Timed out');
      }
      await new Promise(done => setTimeout(done, 100));
    }
    while ((await get('owner', 'open')).status !== 200) {
      await new Promise(done => setTimeout(done, 100));
    }
  }, 60_000);

  afterAll(async () => {
    await backend?.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ['stranger', [200, 404]],
    ['member', [200, 200]],
    ['owner', [200, 200]],
    ['media-admin', [200, 200]],
    ['nobody', [401, 401]],
  ])('gives %s %j for an open and a restricted one', async (user, expected) => {
    const answers = [await get(user, 'open'), await get(user, 'restricted')];
    expect(answers.map(a => a.status)).toEqual(expected);
  });

  it('gives no hint that there is a restricted one', async () => {
    const [restricted, missing] = [
      await get('stranger', 'restricted'),
      await get('stranger', 'missing'),
    ];
    expect(restricted.body.error).toEqual(missing.body.error);
    expect(restricted.headers['content-length']).toBeDefined();
    expect(restricted.text).not.toContain('film');
  });

  it('sends the file itself', async () => {
    const { body } = await get('member', 'restricted');
    expect(body.toString()).toBe('the restricted film');
  });

  it('refuses a forged cookie', async () => {
    const [name, token] = cookies.get('owner')!.split('=');
    const [header, , signature] = token.split('.');
    const payload = Buffer.from(
      JSON.stringify({ sub: 'user:default/owner', iat: 1, exp: 9999999999 }),
    ).toString('base64url');
    const { status } = await request(backend.server)
      .get('/api/media/assets/default/restricted/files/0')
      .set('Cookie', `${name}=${header}.${payload}.${signature}`);
    expect(status).toBe(401);
  });
});

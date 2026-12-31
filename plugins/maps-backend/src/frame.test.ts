import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import request from 'supertest';
import mapsPlugin from './index';

jest.setTimeout(60_000);

async function getFrame(maps: object) {
  const { server } = await startTestBackend({
    features: [
      mapsPlugin,
      catalogServiceMock.factory({ entities: [] }),
      mockServices.rootConfig.factory({
        data: { app: { baseUrl: 'https://backstage.example.com/app' }, maps },
      }),
    ],
  });
  // Without credentials, as a frame has none.
  return request(server).get('/api/maps/frame');
}

describe('/frame', () => {
  const javascript = { apiKey: 'js-key', mapId: '"><script>alert(1)</script>' };

  it('has a policy that keeps its scripts away from the app', async () => {
    const response = await getFrame({ javascript });
    expect(response.status).toBe(200);
    const policy = Object.fromEntries(
      response
        .get('Content-Security-Policy')!
        .split(';')
        .map(each => {
          const [name, ...values] = each.trim().split(' ');
          return [name, values];
        }),
    );
    expect(policy['default-src']).toEqual(["'none'"]);
    expect(policy['frame-ancestors']).toEqual([
      'https://backstage.example.com',
    ]);
    // With `allow-same-origin`, Google's script could act as the user.
    expect(policy.sandbox).toEqual([
      'allow-scripts',
      'allow-popups',
      'allow-popups-to-escape-sandbox',
    ]);
    const [nonce, ...rest] = policy['script-src'];
    expect(rest).toEqual(["'strict-dynamic'"]);
    expect(response.text).toContain(
      `<script nonce="${nonce.slice("'nonce-".length, -1)}"`,
    );
    expect(response.get('X-Frame-Options')).toBeUndefined();
    expect(response.get('Cache-Control')).toBe('no-store');
  });

  it('escapes what is in the config, and has no other key', async () => {
    const { text } = await getFrame({
      javascript,
      geocoding: { apiKey: 'geocoding-key' },
    });
    expect(text).toContain('data-key="js-key"');
    expect(text).not.toContain('<script>alert');
    expect(text).not.toContain('geocoding-key');
  });

  it('is not there without a key', async () => {
    const response = await getFrame({});
    expect(response.status).not.toBe(200);
    expect(response.text).not.toContain('<script');
  });
});

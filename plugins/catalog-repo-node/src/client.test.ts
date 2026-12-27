import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { createGithubClient } from './client';

const repoUrl = 'https://github.com/beverts312/catalog';
const integrationsOf = (github: object[]) =>
  ScmIntegrations.fromConfig(new ConfigReader({ integrations: { github } }));

describe('createGithubClient', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("uses the integration's token and API address", async () => {
    const fetchMock = jest.fn(
      async (_url: unknown, _init?: any) =>
        new Response('{"ok":true}', {
          headers: { 'content-type': 'application/json' },
        }),
    );
    global.fetch = fetchMock as typeof fetch;
    const client = await createGithubClient({
      integrations: integrationsOf([
        {
          host: 'ghe.example.net',
          apiBaseUrl: 'https://ghe.example.net/api/v3',
          token: 'secret',
        },
      ]),
      repoUrl: 'https://ghe.example.net/o/r',
    });
    const { data } = await client.request('GET /repos/{owner}/{repo}', {
      owner: 'o',
      repo: 'r',
    });
    expect(data).toEqual({ ok: true });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://ghe.example.net/api/v3/repos/o/r',
    );
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe(
      'token secret',
    );
  });

  it('uses the credentials provider, as for a GitHub App', async () => {
    const getCredentials = jest.fn(async () => ({
      type: 'app' as const,
      token: 'app-token',
    }));
    await createGithubClient({
      integrations: integrationsOf([{ host: 'github.com' }]),
      credentialsProvider: { getCredentials },
      repoUrl,
    });
    expect(getCredentials).toHaveBeenCalledWith({ url: repoUrl });
  });

  it('says what to configure', async () => {
    await expect(
      createGithubClient({
        integrations: integrationsOf([{ host: 'github.com' }]),
        repoUrl,
      }),
    ).rejects.toThrow(/has no credentials/);
    await expect(
      createGithubClient({
        integrations: integrationsOf([]),
        repoUrl: 'https://git.example.com/o/r',
      }),
    ).rejects.toThrow(/No GitHub integration/);
  });
});

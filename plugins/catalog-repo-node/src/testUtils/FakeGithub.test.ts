import { ConfigReader } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';
import { createGithubClient } from '../client';
import {
  closePullRequest,
  publishPullRequest,
  readGithubRepoFile,
  readGithubRepoFiles,
} from '../github';
import { FakeGithub } from './FakeGithub';

const repo = { owner: 'o', name: 'r', branch: 'main', path: 'entities' };
const pull = { owner: 'o', repo: 'r', pull_number: 100 };

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

/** The client the plugins use, talking to a fake GitHub over HTTP. */
async function setup(token = 'fake-token') {
  const fake = new FakeGithub({
    'entities/a.yaml': 'a: 1\n',
    'entities/b.yaml': 'b: é\n',
  });
  const server = await fake.listen();
  cleanup.push(() => server.close());
  const client = await createGithubClient({
    integrations: ScmIntegrations.fromConfig(
      new ConfigReader({
        integrations: {
          github: [{ host: 'github.example', apiBaseUrl: server.url, token }],
        },
      }),
    ),
    repoUrl: 'https://github.example/o/r',
  });
  const publish = async (path: string, content: string | null) =>
    publishPullRequest({
      client,
      repo,
      branch: 'my-plugin/change',
      changes: [{ path, content }],
      baseSha: (await readGithubRepoFiles({ client, repo })).sha,
      title: 'Change it',
      body: 'Asked for by user:default/jane',
    });
  return { fake, server, client, publish };
}

describe('FakeGithub over HTTP', () => {
  it('serves files, and opens, updates and merges a pull request', async () => {
    const { fake, client, publish } = await setup();
    expect((await readGithubRepoFiles({ client, repo })).files).toEqual([
      { path: 'entities/a.yaml', content: 'a: 1\n' },
      { path: 'entities/b.yaml', content: 'b: é\n' },
    ]);

    expect(await publish('entities/a.yaml', 'a: 2\n')).toMatchObject({
      status: 'created',
      number: 100,
    });
    expect(await publish('entities/a.yaml', null)).toMatchObject({
      status: 'updated',
      number: 100,
    });
    expect(fake.filesOn('main')).toHaveProperty(['entities/a.yaml'], 'a: 1\n');

    await client.request(
      'PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge',
      pull,
    );
    expect(fake.filesOn('main')).toEqual({ 'entities/b.yaml': 'b: é\n' });
    expect(fake.pulls).toMatchObject([{ state: 'closed', merged: true }]);
  });

  it('closes a pull request and deletes its branch', async () => {
    const { fake, client, publish } = await setup();
    await publish('entities/a.yaml', 'a: 2\n');
    await closePullRequest({
      client,
      repo,
      branch: 'my-plugin/change',
      comment: 'No longer needed',
    });
    expect(fake.pulls).toMatchObject([{ state: 'closed', merged: false }]);
    expect(fake.comments).toEqual([{ issue: 100, body: 'No longer needed' }]);
    expect([...fake.refs.keys()]).toEqual(['heads/main']);
  });

  it('keeps other changes to the base when merging, but refuses a conflict', async () => {
    const { fake, publish } = await setup();
    await publish('entities/a.yaml', 'a: 2\n');
    const push = (path: string, content: string) => {
      const files = { ...fake.filesOn('main'), [path]: content };
      const tree = fake.putTree(new Map(Object.entries(files)));
      const main = fake.refs.get('heads/main')!;
      fake.refs.set('heads/main', fake.putCommit(tree, [main], 'other'));
    };

    push('entities/a.yaml', 'a: 3\n');
    expect(() => fake.merge(100)).toThrow(/not mergeable/);
    push('entities/a.yaml', 'a: 1\n');
    push('entities/b.yaml', 'b: 3\n');
    fake.merge(100);
    expect(fake.filesOn('main')).toEqual({
      'entities/a.yaml': 'a: 2\n',
      'entities/b.yaml': 'b: 3\n',
    });
  });

  it('gives a file as JSON, or raw as UrlReader asks for it', async () => {
    const { client, server } = await setup();
    const { data } = await client.request(
      'GET /repos/{owner}/{repo}/contents/{path}',
      { owner: 'o', repo: 'r', path: 'entities/b.yaml' },
    );
    expect(Buffer.from(data.content, 'base64').toString()).toBe('b: é\n');

    const read = (path: string) =>
      fetch(`${server.url}/repos/o/r/contents/${path}?ref=main`, {
        headers: {
          authorization: 'Bearer fake-token',
          accept: 'application/vnd.github.v3.raw',
        },
      });
    expect(await (await read('entities/b.yaml')).text()).toBe('b: é\n');
    expect((await read('entities/none.yaml')).status).toBe(404);
  });

  it('reads one file as it is in a commit', async () => {
    const { fake, client } = await setup();
    const sha = fake.refs.get('heads/main')!;
    const read = (path: string) =>
      readGithubRepoFile({ client, repo, path, sha });
    expect(await read('entities/b.yaml')).toBe('b: é\n');
    expect(await read('entities/none.yaml')).toBeUndefined();
    await expect(
      readGithubRepoFile({
        client: (await setup('wrong')).client,
        repo,
        path: 'entities/b.yaml',
        sha,
      }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('shows a pull request to a browser', async () => {
    const { server, publish } = await setup();
    await publish('entities/a.yaml', 'a: 2\n');
    const response = await fetch(`${server.url}/o/r/pull/100`);
    expect(await response.text()).toBe(
      '#100 Change it (open)\n\nAsked for by user:default/jane\n\n--- entities/a.yaml\na: 2\n\n',
    );
  });

  it('refuses a wrong token and requests it does not know', async () => {
    const wrong = await setup('wrong');
    await expect(
      readGithubRepoFiles({ client: wrong.client, repo }),
    ).rejects.toMatchObject({ status: 401 });
    const { client } = await setup();
    await expect(
      client.request('DELETE /repos/{owner}/{repo}', { owner: 'o', repo: 'r' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

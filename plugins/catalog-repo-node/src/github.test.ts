import { FakeGithub } from './testUtils/FakeGithub';
import {
  closePullRequest,
  commitToBaseBranch,
  listOpenPullRequests,
  publishPullRequest,
  readGithubRepoFiles,
} from './github';

const repo = { owner: 'o', name: 'r', branch: 'main', path: 'entities' };
const branch = 'ubiquiti/import-1';
const start = () =>
  new FakeGithub({
    'entities/a.yaml': 'a: 1\n',
    'entities/b.yml': 'b: 1\n',
    'entities/notes.md': 'notes',
    'users/me.yaml': 'me: 1\n',
  });
const publish = (
  client: FakeGithub,
  changes: { path: string; content: string | null }[],
  baseSha = client.refs.get('heads/main')!,
) =>
  publishPullRequest({
    client,
    repo,
    branch,
    changes,
    baseSha,
    title: 'Import two devices',
    body: 'Asked for by user:default/jane',
  });

describe('readGithubRepoFiles', () => {
  it('reads the YAML files under the path, and says at which commit', async () => {
    const client = start();
    expect(await readGithubRepoFiles({ client, repo })).toEqual({
      sha: client.refs.get('heads/main'),
      files: [
        { path: 'entities/a.yaml', content: 'a: 1\n' },
        { path: 'entities/b.yml', content: 'b: 1\n' },
      ],
    });
  });

  it('refuses a list of files that GitHub cut short', async () => {
    const client = start();
    client.truncated = true;
    await expect(readGithubRepoFiles({ client, repo })).rejects.toThrow(
      /too big/,
    );
  });
});

describe('commitToBaseBranch', () => {
  const changes = [
    { path: 'entities/new.yaml', content: 'new: 1\n' },
    { path: 'entities/b.yml', content: null },
  ];
  const commit = (
    client: FakeGithub,
    baseSha = client.refs.get('heads/main')!,
  ) =>
    commitToBaseBranch({ client, repo, changes, baseSha, message: 'Add new' });

  it('puts one commit on the base branch, without a pull request', async () => {
    const client = start();
    const before = client.refs.get('heads/main');
    const { sha, url } = await commit(client);
    expect(client.refs.get('heads/main')).toBe(sha);
    expect(url).toBe(`https://github.com/o/r/commit/${sha}`);
    expect(client.commits.get(sha)).toMatchObject({
      parents: [before],
      message: 'Add new',
    });
    expect(client.filesOn('main')).toEqual({
      'entities/a.yaml': 'a: 1\n',
      'entities/new.yaml': 'new: 1\n',
      'entities/notes.md': 'notes',
      'users/me.yaml': 'me: 1\n',
    });
    expect(client.pulls).toEqual([]);
    expect([...client.refs.keys()]).toEqual(['heads/main']);
  });

  it('keeps what was committed since the files were read', async () => {
    const client = start();
    const old = client.refs.get('heads/main')!;
    const { sha } = await commit(client);
    await expect(commit(client, old)).rejects.toThrow(
      expect.objectContaining({
        name: 'ConflictError',
        message: "The branch 'main' has just changed. Try again",
      }),
    );
    expect(client.refs.get('heads/main')).toBe(sha);
  });

  it('says when the branch only takes pull requests', async () => {
    const client = start();
    client.protectedBranches.add('main');
    await expect(commit(client)).rejects.toThrow(
      /'main' does not accept direct commits: Changes must be made through/,
    );
  });

  it('needs a change', async () => {
    const client = start();
    await expect(
      commitToBaseBranch({
        client,
        repo,
        changes: [],
        baseSha: 'x',
        message: '',
      }),
    ).rejects.toThrow(/at least one change/);
  });
});

describe('publishPullRequest', () => {
  it('opens a pull request with the given texts, and leaves the base alone', async () => {
    const client = start();
    const main = client.refs.get('heads/main');
    expect(
      await publish(client, [
        { path: 'entities/new.yaml', content: 'new: 1\n' },
        { path: 'entities/a.yaml', content: null },
      ]),
    ).toEqual({
      status: 'created',
      number: 100,
      url: 'https://github.com/o/r/pull/100',
    });
    expect(client.pulls[0]).toMatchObject({
      head: branch,
      base: 'main',
      title: 'Import two devices',
      body: 'Asked for by user:default/jane',
    });
    const commit = client.commits.get(client.refs.get(`heads/${branch}`)!)!;
    expect(commit).toMatchObject({
      message: 'Import two devices',
      parents: [main],
    });
    expect(Object.keys(client.filesOn(branch)).sort()).toEqual([
      'entities/b.yml',
      'entities/new.yaml',
      'entities/notes.md',
      'users/me.yaml',
    ]);
    expect(client.refs.get('heads/main')).toBe(main);
  });

  it('gives back the open pull request when asked for the same twice', async () => {
    const client = start();
    const changes = [{ path: 'entities/new.yaml', content: 'new: 1\n' }];
    await publish(client, changes);
    expect(await publish(client, changes)).toMatchObject({
      status: 'unchanged',
      number: 100,
    });
    expect(client.pulls).toHaveLength(1);
  });

  it('does not undo what was merged after the files were read', async () => {
    const client = start();
    const { sha } = await readGithubRepoFiles({ client, repo });
    // Someone else changes the same file on the base branch meanwhile.
    const merged = client.putCommit(
      client.putTree(
        new Map(
          Object.entries({
            ...client.filesOn('main'),
            'entities/a.yaml': 'a: 1\nowner: them\n',
          }),
        ),
      ),
      [sha],
      'their change',
    );
    client.refs.set('heads/main', merged);

    await publish(
      client,
      [{ path: 'entities/a.yaml', content: 'a: 2\n' }],
      sha,
    );
    // The commit starts from what was read. So GitHub sees both changes and
    // merges them or shows a conflict, where a commit on top of theirs would
    // look like it removes their line on purpose.
    const commit = client.commits.get(client.refs.get(`heads/${branch}`)!)!;
    expect(commit.parents).toEqual([sha]);
    expect(client.filesOn('main')['entities/a.yaml']).toBe(
      'a: 1\nowner: them\n',
    );
  });

  it('refuses no changes, and the base branch', async () => {
    const client = start();
    await expect(publish(client, [])).rejects.toThrow(/at least one change/);
    await expect(
      publishPullRequest({
        client,
        repo,
        branch: 'main',
        changes: [{ path: 'x.yaml', content: '' }],
        baseSha: 'x',
        title: '',
        body: '',
      }),
    ).rejects.toThrow(/base branch/);
    expect(client.calls).toEqual([]);
  });
});

describe('closePullRequest', () => {
  it('closes the pull request with a comment and deletes the branch', async () => {
    const client = start();
    await publish(client, [{ path: 'entities/new.yaml', content: 'x: 1\n' }]);
    expect(
      await closePullRequest({ client, repo, branch, comment: 'Not needed' }),
    ).toMatchObject({ status: 'closed', number: 100 });
    expect(client.comments).toEqual([{ issue: 100, body: 'Not needed' }]);
    expect(client.refs.has(`heads/${branch}`)).toBe(false);
  });

  it('does nothing without one, and never deletes the base branch', async () => {
    const client = start();
    expect(await closePullRequest({ client, repo, branch })).toEqual({
      status: 'nothing-to-do',
    });
    await expect(
      closePullRequest({ client, repo, branch: 'main' }),
    ).rejects.toThrow(/base branch/);
  });
});

describe('listOpenPullRequests', () => {
  const list = (client: FakeGithub) =>
    listOpenPullRequests({ client, repo, branchPrefix: 'ubiquiti/' });

  it('gives the YAML files that each adds or changes', async () => {
    const client = start();
    await publish(client, [
      { path: 'entities/new.yaml', content: 'new: 1\n' },
      { path: 'entities/a.yaml', content: 'a: 2\n' },
      { path: 'entities/b.yml', content: null },
      { path: 'entities/notes.md', content: 'more' },
    ]);
    expect(await list(client)).toEqual([
      {
        number: 100,
        url: 'https://github.com/o/r/pull/100',
        branch,
        files: [
          { path: 'entities/a.yaml', content: 'a: 2\n' },
          { path: 'entities/new.yaml', content: 'new: 1\n' },
        ],
      },
    ]);
  });

  it('leaves out other branches, forks and closed ones', async () => {
    const client = start();
    const open = (from: string) =>
      publishPullRequest({
        client,
        repo,
        branch: from,
        changes: [{ path: 'x.yaml', content: `x: ${from}` }],
        baseSha: client.refs.get('heads/main')!,
        title: from,
        body: '',
      });
    await open('hue/1');
    await open('ubiquiti/fork');
    client.pulls[1].fromFork = true;
    await open('ubiquiti/closed');
    await closePullRequest({ client, repo, branch: 'ubiquiti/closed' });
    expect(await list(client)).toEqual([]);
  });

  it('reads every page', async () => {
    const client = start();
    await publish(
      client,
      Array.from({ length: 100 }, (_, i) => ({
        path: `new/${i}.yaml`,
        content: `n: ${i}`,
      })),
    );
    const other = client.pulls[0];
    client.pulls = [
      ...Array.from({ length: 100 }, (_, i) => ({
        ...other,
        number: i,
        head: `other/${i}`,
      })),
      other,
    ];
    const [found, ...rest] = await list(client);
    expect(rest).toEqual([]);
    expect(found.files).toHaveLength(100);
  });
});

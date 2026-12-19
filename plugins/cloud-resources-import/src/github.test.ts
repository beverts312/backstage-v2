import { createHash } from 'node:crypto';
import {
  GithubClient,
  importBranchName,
  publishPlan,
  readGithubRepoFiles,
} from './github';
import { ImportPlan, PlannedChange } from './plan';

const sha = (value: unknown) =>
  createHash('sha1').update(JSON.stringify(value)).digest('hex');

class NotFound extends Error {
  status = 404;
}

/** Just enough of GitHub's git data and pulls APIs, in memory. */
class FakeGithub implements GithubClient {
  refs = new Map<string, string>();
  commits = new Map<
    string,
    { tree: string; parents: string[]; message: string }
  >();
  trees = new Map<string, Map<string, string>>(); // tree sha → path → content
  pulls: {
    number: number;
    head: string;
    base: string;
    state: string;
    title: string;
    body: string;
    html_url: string;
  }[] = [];
  comments: { issue: number; body: string }[] = [];
  calls: string[] = [];
  truncated = false;

  constructor(files: Record<string, string>) {
    const tree = this.putTree(new Map(Object.entries(files)));
    const commit = this.putCommit(tree, [], 'initial');
    this.refs.set('heads/main', commit);
  }

  putTree(files: Map<string, string>) {
    const id = sha([...files].sort());
    this.trees.set(id, files);
    return id;
  }

  putCommit(tree: string, parents: string[], message: string) {
    const id = sha({ tree, parents, message, n: this.commits.size });
    this.commits.set(id, { tree, parents, message });
    return id;
  }

  /** The files on a branch. */
  filesOn(branch: string) {
    const commit = this.commits.get(this.refs.get(`heads/${branch}`)!)!;
    return Object.fromEntries(this.trees.get(commit.tree)!);
  }

  async request(route: string, p: Record<string, any> = {}) {
    this.calls.push(route);
    switch (route) {
      case 'GET /repos/{owner}/{repo}/git/ref/{ref}': {
        const target = this.refs.get(p.ref);
        if (!target) throw new NotFound(p.ref);
        return { data: { object: { sha: target } } };
      }
      case 'GET /repos/{owner}/{repo}/git/commits/{commit_sha}': {
        const c = this.commits.get(p.commit_sha)!;
        return {
          data: {
            tree: { sha: c.tree },
            parents: c.parents.map(s => ({ sha: s })),
          },
        };
      }
      case 'GET /repos/{owner}/{repo}/git/trees/{tree_sha}': {
        const files = this.trees.get(p.tree_sha)!;
        return {
          data: {
            truncated: this.truncated,
            tree: [...files].map(([path, content]) => ({
              path,
              type: 'blob',
              sha: `blob:${Buffer.from(content).toString('base64')}`,
            })),
          },
        };
      }
      case 'GET /repos/{owner}/{repo}/git/blobs/{file_sha}':
        return {
          data: {
            content: p.file_sha.slice('blob:'.length),
            encoding: 'base64',
          },
        };
      case 'POST /repos/{owner}/{repo}/git/trees': {
        const files = new Map(this.trees.get(p.base_tree)!);
        for (const entry of p.tree) {
          if (entry.sha === null) files.delete(entry.path);
          else files.set(entry.path, entry.content);
        }
        return { data: { sha: this.putTree(files) } };
      }
      case 'POST /repos/{owner}/{repo}/git/commits':
        return { data: { sha: this.putCommit(p.tree, p.parents, p.message) } };
      case 'POST /repos/{owner}/{repo}/git/refs':
        this.refs.set(p.ref.replace(/^refs\//, ''), p.sha);
        return { data: {} };
      case 'PATCH /repos/{owner}/{repo}/git/refs/{ref}':
        if (!p.force) throw new Error('expected a forced update');
        this.refs.set(p.ref, p.sha);
        return { data: {} };
      case 'DELETE /repos/{owner}/{repo}/git/refs/{ref}':
        this.refs.delete(p.ref);
        return { data: {} };
      case 'GET /repos/{owner}/{repo}/pulls':
        return {
          data: this.pulls.filter(
            pr =>
              pr.state === p.state &&
              `${p.owner}:${pr.head}` === p.head &&
              pr.base === p.base,
          ),
        };
      case 'POST /repos/{owner}/{repo}/pulls': {
        const number = 100 + this.pulls.length;
        this.pulls.push({
          number,
          head: p.head,
          base: p.base,
          state: 'open',
          title: p.title,
          body: p.body,
          html_url: `https://github.com/o/r/pull/${number}`,
        });
        return { data: this.pulls[this.pulls.length - 1] };
      }
      case 'PATCH /repos/{owner}/{repo}/pulls/{pull_number}': {
        const pr = this.pulls.find(x => x.number === p.pull_number)!;
        Object.assign(
          pr,
          Object.fromEntries(
            ['state', 'title', 'body'].filter(k => k in p).map(k => [k, p[k]]),
          ),
        );
        return { data: pr };
      }
      case 'POST /repos/{owner}/{repo}/issues/{issue_number}/comments':
        this.comments.push({ issue: p.issue_number, body: p.body });
        return { data: {} };
      default:
        throw new Error(`Unexpected request ${route}`);
    }
  }
}

const config = {
  name: 'prod-clouds',
  repo: { owner: 'o', name: 'r', branch: 'main', path: 'cloud-resources' },
};

const base = { key: 'aws:arn:x', name: 'n', vendor: 'aws', type: 'queue' };
const create = (path: string, content: string): PlannedChange => ({
  ...base,
  action: 'create',
  path,
  content,
  unresolved: [],
});
const remove = (path: string): PlannedChange => ({
  ...base,
  action: 'delete',
  path,
});
const planOf = (changes: PlannedChange[]): ImportPlan => ({
  configName: 'prod-clouds',
  changes,
  failedScopes: [],
  keptFiles: [],
  skipped: [],
  warnings: [],
});

describe('readGithubRepoFiles', () => {
  it('reads the YAML files under the path at the base commit', async () => {
    const gh = new FakeGithub({
      'cloud-resources/aws/a.yaml': 'a: 1\n',
      'cloud-resources/aws/b.yml': 'b: 2\n',
      'cloud-resources/README.md': 'notes',
      'users/x.yaml': 'x: 1\n',
    });
    const result = await readGithubRepoFiles({ client: gh, repo: config.repo });
    expect(result).toEqual({
      sha: gh.refs.get('heads/main'),
      files: [
        { path: 'cloud-resources/aws/a.yaml', content: 'a: 1\n' },
        { path: 'cloud-resources/aws/b.yml', content: 'b: 2\n' },
      ],
    });
  });

  it('refuses trees GitHub cuts short', async () => {
    const gh = new FakeGithub({});
    gh.truncated = true;
    await expect(
      readGithubRepoFiles({ client: gh, repo: config.repo }),
    ).rejects.toThrow(/local checkout/);
  });
});

describe('publishPlan', () => {
  const start = () =>
    new FakeGithub({
      'cloud-resources/aws/prod/queue/old.yaml': 'old: true\n',
      'users/me.yaml': 'me: 1\n',
    });

  it('opens a PR with one commit on top of the base branch', async () => {
    const gh = start();
    const baseSha = gh.refs.get('heads/main')!;
    const result = await publishPlan({
      client: gh,
      config,
      plan: planOf([
        create('cloud-resources/aws/prod/queue/new.yaml', 'new: true\n'),
        remove('cloud-resources/aws/prod/queue/old.yaml'),
      ]),
      baseSha,
    });
    expect(result).toEqual({
      status: 'created',
      number: 100,
      url: 'https://github.com/o/r/pull/100',
    });
    expect(gh.filesOn(importBranchName('prod-clouds'))).toEqual({
      'cloud-resources/aws/prod/queue/new.yaml': 'new: true\n',
      'users/me.yaml': 'me: 1\n',
    });
    const head = gh.commits.get(
      gh.refs.get('heads/cloud-import/prod-clouds')!,
    )!;
    expect(head.parents).toEqual([baseSha]);
    expect(head.message).toMatch(
      /^Cloud resources import: prod-clouds \(\+1 ~0 -1\)/,
    );
    expect(gh.pulls[0]).toMatchObject({
      head: 'cloud-import/prod-clouds',
      base: 'main',
      title: 'Cloud resources import: prod-clouds (+1 ~0 -1)',
      body: expect.stringContaining('### Deletions'),
    });
    expect(gh.filesOn('main')).toHaveProperty([
      'cloud-resources/aws/prod/queue/old.yaml',
    ]);
  });

  it('resets the branch and updates the open PR on the next run', async () => {
    const gh = start();
    await publishPlan({
      client: gh,
      config,
      plan: planOf([create('cloud-resources/a.yaml', 'a: 1\n')]),
    });
    const result = await publishPlan({
      client: gh,
      config,
      plan: planOf([create('cloud-resources/b.yaml', 'b: 1\n')]),
    });
    expect(result).toMatchObject({ status: 'updated', number: 100 });
    expect(gh.pulls).toHaveLength(1);
    expect(gh.pulls[0].title).toBe(
      'Cloud resources import: prod-clouds (+1 ~0 -0)',
    );
    const files = gh.filesOn('cloud-import/prod-clouds');
    expect(files).toHaveProperty(['cloud-resources/b.yaml']);
    expect(files).not.toHaveProperty(['cloud-resources/a.yaml']);
    const head = gh.commits.get(
      gh.refs.get('heads/cloud-import/prod-clouds')!,
    )!;
    expect(head.parents).toEqual([gh.refs.get('heads/main')]);
  });

  it('leaves the branch alone when it already has the changes', async () => {
    const gh = start();
    const plan = planOf([create('cloud-resources/a.yaml', 'a: 1\n')]);
    await publishPlan({ client: gh, config, plan });
    const before = gh.refs.get('heads/cloud-import/prod-clouds');
    gh.calls = [];
    const result = await publishPlan({ client: gh, config, plan });
    expect(result).toMatchObject({ status: 'unchanged', number: 100 });
    expect(gh.refs.get('heads/cloud-import/prod-clouds')).toBe(before);
    expect(gh.calls).not.toContain('POST /repos/{owner}/{repo}/git/commits');
  });

  it('closes the PR and deletes the branch when there is nothing to do', async () => {
    const gh = start();
    await publishPlan({
      client: gh,
      config,
      plan: planOf([create('cloud-resources/a.yaml', 'a: 1\n')]),
    });
    const result = await publishPlan({ client: gh, config, plan: planOf([]) });
    expect(result).toEqual({
      status: 'closed',
      number: 100,
      url: 'https://github.com/o/r/pull/100',
    });
    expect(gh.pulls[0].state).toBe('closed');
    expect(gh.comments).toEqual([
      { issue: 100, body: expect.stringContaining('nothing to change') },
    ]);
    expect(gh.refs.has('heads/cloud-import/prod-clouds')).toBe(false);
  });

  it('does nothing for an empty plan without a PR', async () => {
    const gh = start();
    expect(await publishPlan({ client: gh, config, plan: planOf([]) })).toEqual(
      {
        status: 'nothing-to-do',
      },
    );
    expect(gh.calls.filter(c => !c.startsWith('GET'))).toEqual([]);
  });

  it('passes other errors on', async () => {
    const gh = start();
    const failing: GithubClient = {
      request: async (route, params) => {
        if (route === 'POST /repos/{owner}/{repo}/git/trees') {
          throw Object.assign(new Error('Forbidden'), { status: 403 });
        }
        return gh.request(route, params);
      },
    };
    await expect(
      publishPlan({
        client: failing,
        config,
        plan: planOf([create('cloud-resources/a.yaml', 'a: 1\n')]),
      }),
    ).rejects.toThrow('Forbidden');
  });
});

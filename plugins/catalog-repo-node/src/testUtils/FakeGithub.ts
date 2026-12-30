import { createHash } from 'node:crypto';
import http, { IncomingMessage, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { GithubClient } from '../types';

const sha = (value: unknown) =>
  createHash('sha1').update(JSON.stringify(value)).digest('hex');

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
/** One page of a list, as GitHub gives it. */
const pageOf = <T>(items: T[], p: Record<string, any>): T[] => {
  const size = Number(p.per_page ?? 30);
  const start = (Number(p.page ?? 1) - 1) * size;
  return items.slice(start, start + size);
};
const blobSha = (content: string) => sha({ blob: content });
/** The URL of a repo in the API. `apiUrl` is only known over HTTP. */
const apiUrlOf = (p: Record<string, any>) =>
  `${p.apiUrl ?? 'https://api.github.com'}/repos/${p.owner}/${p.repo}`;
const notFound = () => new HttpError(404, 'Not Found');

/** Options for a {@link FakeGithub}. @public */
export interface FakeGithubOptions {
  /** The only token that `handler` accepts. Defaults to `fake-token`. */
  token?: string;
  /**
   * Where pull requests can be seen, for their links. When it is where
   * `handler` is mounted, the links work.
   */
  url?: string;
}

/** A pull request on a {@link FakeGithub}. @public */
export interface FakePullRequest {
  number: number;
  head: string;
  base: string;
  state: string;
  merged: boolean;
  title: string;
  body: string;
  html_url: string;
  /** Set it to make the pull request look like one from a fork. */
  fromFork?: boolean;
}

/** A fake GitHub that is listening. @public */
export interface RunningFakeGithub {
  /** For `apiBaseUrl` in `integrations.github`. */
  url: string;
  close(): Promise<void>;
}

/** The requests it knows, as Octokit writes them. */
const ROUTES = [
  'GET /repos/{owner}/{repo}/git/ref/{ref}',
  'GET /repos/{owner}/{repo}/commits/{ref}/status',
  'GET /repos/{owner}/{repo}/git/commits/{commit_sha}',
  'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
  'GET /repos/{owner}/{repo}/git/blobs/{file_sha}',
  'GET /repos/{owner}/{repo}/contents/{path}',
  'POST /repos/{owner}/{repo}/git/trees',
  'POST /repos/{owner}/{repo}/git/commits',
  'POST /repos/{owner}/{repo}/git/refs',
  'PATCH /repos/{owner}/{repo}/git/refs/{ref}',
  'DELETE /repos/{owner}/{repo}/git/refs/{ref}',
  'GET /repos/{owner}/{repo}/pulls',
  'POST /repos/{owner}/{repo}/pulls',
  'GET /repos/{owner}/{repo}/pulls/{pull_number}/files',
  'PATCH /repos/{owner}/{repo}/pulls/{pull_number}',
  'PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge',
  'POST /repos/{owner}/{repo}/issues/{issue_number}/comments',
].map(route => {
  const [method, path] = route.split(' ');
  const pattern = path
    // Paths of files and names of refs can have slashes.
    .replace(/\{(path|ref)\}/, '(?<$1>.+)')
    .replace(/\{(\w+)\}/g, '(?<$1>[^/]+)');
  return { route, method, pattern: new RegExp(`^${pattern}$`) };
});
const NUMBERS = ['pull_number', 'issue_number'];

/**
 * Just enough of GitHub for one repo, in memory: the parts of its git data,
 * contents and pulls APIs that this library and Backstage's `UrlReader` use
 * to read files, also with a glob, open pull requests and commit to a branch.
 * It has the given files on `main`.
 *
 * It can be used as the `client` itself. To put it in the place of GitHub in
 * a backend, mount `handler`, or use `listen` for a server of its own, and set
 * `apiBaseUrl` in `integrations.github`.
 *
 * @public
 */
export class FakeGithub implements GithubClient {
  refs = new Map<string, string>();
  commits = new Map<
    string,
    { tree: string; parents: string[]; message: string }
  >();
  trees = new Map<string, Map<string, string>>(); // tree sha → path → content
  private readonly blobs = new Map<string, string>(); // blob sha → content
  pulls: FakePullRequest[] = [];
  comments: { issue: number; body: string }[] = [];
  calls: string[] = [];
  truncated = false;
  /** Branches that can only be changed by pull request. */
  protectedBranches = new Set<string>();
  private readonly token: string;
  private readonly url: string;

  constructor(files: Record<string, string>, options: FakeGithubOptions = {}) {
    this.token = options.token ?? 'fake-token';
    this.url = options.url ?? 'https://github.com';
    const tree = this.putTree(new Map(Object.entries(files)));
    const commit = this.putCommit(tree, [], 'initial');
    this.refs.set('heads/main', commit);
  }

  putTree(files: Map<string, string>) {
    const id = sha([...files].sort());
    this.trees.set(id, files);
    for (const content of files.values()) {
      this.blobs.set(blobSha(content), content);
    }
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

  /** Merges a pull request, as a reviewer would. Returns the new commit. */
  merge(number: number): string {
    const pr = this.pullRequest(number);
    const commitOf = (branch: string) => {
      const id = this.refs.get(`heads/${branch}`)!;
      const { tree, parents } = this.commits.get(id)!;
      return { id, parents, files: this.trees.get(tree)! };
    };
    const base = commitOf(pr.base);
    const head = commitOf(pr.head);
    const before = this.trees.get(this.commits.get(head.parents[0])!.tree)!;

    const merged = new Map(base.files);
    for (const path of new Set([...before.keys(), ...head.files.keys()])) {
      const content = head.files.get(path);
      if (content !== before.get(path)) {
        const current = base.files.get(path);
        if (current !== before.get(path) && current !== content) {
          throw new HttpError(405, 'Pull Request is not mergeable');
        }
        if (content === undefined) merged.delete(path);
        else merged.set(path, content);
      }
    }
    const commit = this.putCommit(
      this.putTree(merged),
      [base.id, head.id],
      pr.title,
    );
    this.refs.set(`heads/${pr.base}`, commit);
    Object.assign(pr, { state: 'closed', merged: true });
    return commit;
  }

  /** Handles a request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    this.handle(request, response).catch(error => {
      response.writeHead(error.status ?? 500, {
        'content-type': 'application/json',
      });
      response.end(JSON.stringify({ message: error.message }));
    });
  };

  /** Listens on a free port of this machine. */
  async listen(): Promise<RunningFakeGithub> {
    const server = http.createServer(this.handler);
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    return {
      url: `http://127.0.0.1:${port}`,
      close: () =>
        new Promise(resolve => {
          server.close(() => resolve());
          server.closeAllConnections();
        }),
    };
  }

  async request(
    route: string,
    p: Record<string, any> = {},
  ): Promise<{ data: any }> {
    this.calls.push(route);
    switch (route) {
      case 'GET /repos/{owner}/{repo}/git/ref/{ref}': {
        const target = this.refs.get(p.ref);
        if (!target) throw notFound();
        return { data: { object: { sha: target } } };
      }
      // What `UrlReader` starts from, to find files with a glob.
      case 'GET /repos/{owner}/{repo}/commits/{ref}/status': {
        const target =
          this.refs.get(`heads/${p.ref}`) ??
          (this.commits.has(p.ref) ? p.ref : undefined);
        if (!target) throw notFound();
        return {
          data: {
            sha: target,
            repository: { trees_url: `${apiUrlOf(p)}/git/trees{/sha}` },
          },
        };
      }
      case 'GET /repos/{owner}/{repo}/git/commits/{commit_sha}': {
        const c = this.commits.get(p.commit_sha);
        if (!c) throw notFound();
        return {
          data: {
            tree: { sha: c.tree },
            parents: c.parents.map(s => ({ sha: s })),
          },
        };
      }
      case 'GET /repos/{owner}/{repo}/git/trees/{tree_sha}': {
        // GitHub takes a commit here too.
        const files = this.trees.get(
          this.commits.get(p.tree_sha)?.tree ?? p.tree_sha,
        );
        if (!files) throw notFound();
        return {
          data: {
            truncated: this.truncated,
            tree: [...files].map(([path, content]) => ({
              path,
              type: 'blob',
              sha: blobSha(content),
              url: `${apiUrlOf(p)}/git/blobs/${blobSha(content)}`,
            })),
          },
        };
      }
      case 'GET /repos/{owner}/{repo}/git/blobs/{file_sha}': {
        const content = this.blobs.get(p.file_sha);
        if (content === undefined) throw notFound();
        return {
          data: {
            content: Buffer.from(content).toString('base64'),
            encoding: 'base64',
          },
        };
      }
      case 'GET /repos/{owner}/{repo}/contents/{path}': {
        const commit = this.refs.get(`heads/${p.ref ?? 'main'}`) ?? p.ref;
        const tree = this.trees.get(this.commits.get(commit)?.tree ?? '');
        const content = tree?.get(p.path);
        if (content === undefined) throw notFound();
        return {
          data: {
            type: 'file',
            path: p.path,
            content: Buffer.from(content).toString('base64'),
            encoding: 'base64',
          },
        };
      }
      case 'POST /repos/{owner}/{repo}/git/trees': {
        const files = new Map(this.trees.get(p.base_tree)!);
        for (const entry of p.tree) {
          if (entry.sha === null) files.delete(entry.path);
          else files.set(entry.path, entry.content);
        }
        return { data: { sha: this.putTree(files) } };
      }
      case 'POST /repos/{owner}/{repo}/git/commits': {
        const commit = this.putCommit(p.tree, p.parents, p.message);
        return {
          data: {
            sha: commit,
            html_url: `${this.url}/${p.owner}/${p.repo}/commit/${commit}`,
          },
        };
      }
      case 'POST /repos/{owner}/{repo}/git/refs':
        this.refs.set(p.ref.replace(/^refs\//, ''), p.sha);
        return { data: {} };
      case 'PATCH /repos/{owner}/{repo}/git/refs/{ref}':
        if (this.protectedBranches.has(p.ref.replace(/^heads\//, ''))) {
          throw new HttpError(
            422,
            'Changes must be made through a pull request.',
          );
        }
        if (
          !p.force &&
          !this.commits.get(p.sha)?.parents.includes(this.refs.get(p.ref)!)
        ) {
          throw new HttpError(422, 'Update is not a fast forward');
        }
        this.refs.set(p.ref, p.sha);
        return { data: {} };
      case 'DELETE /repos/{owner}/{repo}/git/refs/{ref}':
        this.refs.delete(p.ref);
        return { data: {} };
      case 'GET /repos/{owner}/{repo}/pulls':
        return {
          data: pageOf(
            this.pulls.filter(
              pr =>
                pr.state === p.state &&
                (!p.head || `${p.owner}:${pr.head}` === p.head) &&
                pr.base === p.base,
            ),
            p,
          ).map(pr => ({
            ...pr,
            head: { ref: pr.head, repo: { id: pr.fromFork ? 2 : 1 } },
            base: { ref: pr.base, repo: { id: 1 } },
          })),
        };
      case 'GET /repos/{owner}/{repo}/pulls/{pull_number}/files':
        return {
          data: pageOf(
            this.changesOf(this.pullRequest(p.pull_number)).map(
              ({ path, before, after }) => {
                let status = 'modified';
                if (before === undefined) status = 'added';
                if (after === undefined) status = 'removed';
                return {
                  filename: path,
                  status,
                  sha: blobSha(after ?? before ?? ''),
                };
              },
            ),
            p,
          ),
        };
      case 'POST /repos/{owner}/{repo}/pulls': {
        const number = 100 + this.pulls.length;
        this.pulls.push({
          number,
          head: p.head,
          base: p.base,
          state: 'open',
          merged: false,
          title: p.title,
          body: p.body,
          html_url: `${this.url}/${p.owner}/${p.repo}/pull/${number}`,
        });
        return { data: this.pulls[this.pulls.length - 1] };
      }
      case 'PATCH /repos/{owner}/{repo}/pulls/{pull_number}': {
        const pr = this.pullRequest(p.pull_number);
        Object.assign(
          pr,
          Object.fromEntries(
            ['state', 'title', 'body'].filter(k => k in p).map(k => [k, p[k]]),
          ),
        );
        return { data: pr };
      }
      case 'PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge':
        return { data: { sha: this.merge(p.pull_number), merged: true } };
      case 'POST /repos/{owner}/{repo}/issues/{issue_number}/comments':
        this.comments.push({ issue: p.issue_number, body: p.body });
        return { data: {} };
      default:
        throw new Error(`Unexpected request ${route}`);
    }
  }

  private pullRequest(number: number): FakePullRequest {
    const pr = this.pulls.find(candidate => candidate.number === number);
    if (!pr) throw notFound();
    return pr;
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const page = url.pathname.match(/^\/[^/]+\/[^/]+\/pull\/(\d+)$/);
    if (request.method === 'GET' && page) {
      response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(this.describe(this.pullRequest(Number(page[1]))));
      return;
    }
    const commit = url.pathname.match(/^\/[^/]+\/[^/]+\/commit\/(\w+)$/);
    if (request.method === 'GET' && commit) {
      response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(this.describeCommit(commit[1]));
      return;
    }

    const [, token] =
      request.headers.authorization?.match(/^(?:token|bearer) (.+)$/i) ?? [];
    if (token !== this.token) {
      throw new HttpError(401, 'Bad credentials');
    }
    // Express takes the path that this is mounted at off `url`.
    const { originalUrl = '' } = request as { originalUrl?: string };
    const mountedAt = originalUrl.slice(
      0,
      Math.max(0, originalUrl.length - (request.url ?? '').length),
    );
    const apiUrl = `http://${request.headers.host}${mountedAt}`;
    for (const { route, method, pattern } of ROUTES) {
      const match = request.method === method && url.pathname.match(pattern);
      if (match) {
        const { data } = await this.request(route, {
          ...Object.fromEntries(url.searchParams),
          ...(await readBody(request)),
          ...Object.fromEntries(
            Object.entries(match.groups!).map(([key, value]) => [
              key,
              NUMBERS.includes(key) ? Number(value) : decodeURIComponent(value),
            ]),
          ),
          apiUrl,
        });
        if (/[.]raw\b/.test(request.headers.accept ?? '')) {
          response.end(Buffer.from(data.content, 'base64'));
        } else {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(JSON.stringify(data));
        }
        return;
      }
    }
    throw notFound();
  }

  /** What a pull request says and changes, to read in a browser. */
  private describe(pr: FakePullRequest): string {
    const state = pr.merged ? 'merged' : pr.state;
    return textOf(
      [`#${pr.number} ${pr.title} (${state})`, '', pr.body],
      this.changesOf(pr),
    );
  }

  /** What a commit says and changes, to read in a browser. */
  private describeCommit(id: string): string {
    const commit = this.commits.get(id);
    if (!commit) throw notFound();
    return textOf([commit.message], this.changesIn(id));
  }

  /** The files a pull request changes. None if its branch is gone. */
  private changesOf(pr: FakePullRequest): Change[] {
    return this.changesIn(this.refs.get(`heads/${pr.head}`) ?? '');
  }

  /** The files a commit changes. */
  private changesIn(id: string): Change[] {
    const head = this.commits.get(id);
    if (!head) return [];
    const parent = this.commits.get(head.parents[0]);
    const before =
      this.trees.get(parent?.tree ?? '') ?? new Map<string, string>();
    const after = this.trees.get(head.tree)!;
    return [...new Set([...before.keys(), ...after.keys()])]
      .map(path => ({
        path,
        before: before.get(path),
        after: after.get(path),
      }))
      .filter(change => change.before !== change.after);
  }
}

interface Change {
  path: string;
  before?: string;
  after?: string;
}

function textOf(lines: string[], changes: Change[]): string {
  const files = changes.flatMap(({ path, after }) => [
    '',
    `--- ${path}`,
    after ?? '(deleted)',
  ]);
  return `${[...lines, ...files].join('\n')}\n`;
}

async function readBody(request: IncomingMessage): Promise<object> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

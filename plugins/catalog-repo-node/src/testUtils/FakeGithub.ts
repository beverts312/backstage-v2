import { createHash } from 'node:crypto';
import { GithubClient } from '../types';

const sha = (value: unknown) =>
  createHash('sha1').update(JSON.stringify(value)).digest('hex');

class NotFound extends Error {
  status = 404;
}

/** Just enough of GitHub's git data and pulls APIs, in memory. */
export class FakeGithub implements GithubClient {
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

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from './lib/git';

const AUTHOR = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];

/** A local bare repo that stands in for GitHub, and a fake of its API. */
export async function createFakeGithub() {
  const root = await mkdtemp(join(tmpdir(), 'temporal-worker-'));
  const remote = join(root, 'remote.git');
  const seed = join(root, 'seed');
  await git(['init', '--quiet', '--bare', '-b', 'main', remote], { cwd: root });
  await git(['clone', '--quiet', remote, seed], { cwd: root });

  /** Commit a file to main, as someone else would. */
  const commit = async (path: string, content: string) => {
    await git(['pull', '--quiet', 'origin', 'main'], { cwd: seed }).catch(
      () => undefined, // empty on the first commit
    );
    await writeFile(join(seed, path), content);
    await git(['add', '--all'], { cwd: seed });
    await git([...AUTHOR, 'commit', '--quiet', '-m', path], { cwd: seed });
    await git(['push', '--quiet', 'origin', 'HEAD:main'], { cwd: seed });
  };
  await commit('README.md', 'hello');

  const pulls: any[] = [];
  const repoInfo = { archived: false, default_branch: 'main' };
  const request = jest.fn(async (route: string, params: any = {}) => {
    switch (route) {
      case 'GET /repos/{owner}/{repo}':
        return { data: repoInfo };
      case 'GET /repos/{owner}/{repo}/pulls':
        return {
          data: pulls.filter(p => `${params.owner}:${p.head}` === params.head),
        };
      case 'POST /repos/{owner}/{repo}/pulls': {
        const number = pulls.length + 1;
        const pull = { ...params, number, html_url: `https://pr/${number}` };
        pulls.push(pull);
        return { data: pull };
      }
      case 'PATCH /repos/{owner}/{repo}/pulls/{pull_number}': {
        const pull = pulls.find(p => p.number === params.pull_number);
        return { data: Object.assign(pull, params) };
      }
      default:
        throw new Error(`Unexpected request: ${route}`);
    }
  });

  return {
    root,
    remote,
    remoteUrl: () => `file://${remote}`,
    workDir: join(root, 'work'),
    client: { request },
    pulls,
    repoInfo,
    commit,
    /** Run git in the remote, e.g. to read what was pushed. */
    git: (...args: string[]) => git(args, { cwd: remote }),
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

export type FakeGithub = Awaited<ReturnType<typeof createFakeGithub>>;

export const testEntity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'github-shop',
    annotations: { 'github.com/project-slug': 'acme/shop' },
  },
  spec: { type: 'github-repo' },
};

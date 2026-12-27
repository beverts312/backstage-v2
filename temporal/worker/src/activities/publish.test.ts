import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MockActivityEnvironment } from '@temporalio/testing';
import { git } from '../lib/git';
import { FakeGithub, createFakeGithub } from '../testUtils';
import type { PublishOptions } from '../types';
import { createCheckoutActivities, prepareWorkDir } from './checkout';
import { changeBranch, createPublishActivities } from './publish';

const repo = { owner: 'acme', name: 'shop', baseBranch: 'main' };

describe('checkoutRepo and publishRepo', () => {
  let github: FakeGithub;
  const env = new MockActivityEnvironment();

  beforeEach(async () => {
    github = await createFakeGithub();
  });
  afterEach(() => github.cleanup());

  const deps = () => ({
    workDir: github.workDir,
    githubToken: 'secret',
    remoteUrl: github.remoteUrl,
    github: github.client,
    gitAuthor: { name: 'Bot', email: 'bot@example.com' },
  });

  async function checkout() {
    const checkoutId = randomUUID();
    const { checkoutRepo } = createCheckoutActivities(deps());
    const info = await env.run(checkoutRepo, { checkoutId, repo });
    return { checkoutId, ...info };
  }

  function publish(
    c: { checkoutId: string; baseSha: string },
    options: PublishOptions,
    changeId = 'change-1',
  ) {
    const { checkoutId, baseSha } = c;
    return env.run(createPublishActivities(deps()).publishRepo, {
      checkoutId,
      baseSha,
      changeId,
      name: 'test',
      repo,
      publish: options,
    });
  }

  it('opens one pull request, however often it is repeated', async () => {
    const c = await checkout();
    await writeFile(join(c.dir, 'new.md'), 'new');
    const first = await publish(c, { mode: 'pull-request', title: 'feat: x' });
    const second = await publish(c, { mode: 'pull-request', title: 'feat: x' });
    expect(first).toMatchObject({ status: 'pull-request', number: 1 });
    expect(second).toEqual(first);
    expect(github.pulls).toHaveLength(1);
    const branch = (first as any).branch;
    await expect(github.git('show', `${branch}:new.md`)).resolves.toBe('new');
    await expect(
      github.git('rev-list', '--count', `main..${branch}`),
    ).resolves.toBe('1');
    await expect(github.git('show', 'main:new.md')).rejects.toThrow();
  });

  it('squashes commits that an action made', async () => {
    const c = await checkout();
    await writeFile(join(c.dir, 'a'), 'a');
    await git(['add', '-A'], { cwd: c.dir });
    await git(
      ['-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'own'],
      { cwd: c.dir },
    );
    await expect(publish(c, { mode: 'push', title: 't' })).resolves.toEqual(
      expect.objectContaining({ status: 'pushed', branch: 'main' }),
    );
    await expect(
      github.git('log', '-1', '--format=%an %s', 'main'),
    ).resolves.toBe('Bot t');
  });

  it('does not push again from a fresh checkout after its result was lost', async () => {
    const c = await checkout();
    await writeFile(join(c.dir, 'log'), '1');
    const first = await publish(c, { mode: 'push' });
    await github.commit('other', 'x');
    const again = await checkout();
    await writeFile(join(again.dir, 'log'), '2');
    await expect(publish(again, { mode: 'push' })).resolves.toEqual(first);
    await expect(github.git('show', 'main:log')).resolves.toBe('1');
  });

  it('refuses to push over a base branch that moved', async () => {
    const c = await checkout();
    await github.commit('other', 'x');
    await writeFile(join(c.dir, 'new'), 'new');
    await expect(publish(c, { mode: 'push' })).rejects.toMatchObject({
      type: 'BaseMoved',
      nonRetryable: true,
    });
    await expect(github.git('show', 'main:other')).resolves.toBe('x');
  });

  it('reports a push that the remote declines', async () => {
    const hook = join(github.remote, 'hooks/pre-receive');
    await writeFile(hook, '#!/bin/sh\necho protected\nexit 1\n');
    await chmod(hook, 0o755);
    const c = await checkout();
    await writeFile(join(c.dir, 'new'), 'new');
    await expect(publish(c, { mode: 'push' })).rejects.toMatchObject({
      type: 'PushRejected',
    });
  });

  it('reports a dry run and no changes without publishing', async () => {
    const c = await checkout();
    await expect(publish(c, { mode: 'pull-request' })).resolves.toEqual({
      status: 'nothing-to-do',
    });
    await writeFile(join(c.dir, 'new.md'), 'new');
    await expect(publish(c, { mode: 'none' })).resolves.toMatchObject({
      status: 'dry-run',
      diffStat: expect.stringContaining('new.md'),
    });
    await expect(github.git('branch', '--list')).resolves.toBe('* main');
    expect(github.client.request).not.toHaveBeenCalled();
  });

  it('keeps the token out of the checkout', async () => {
    const c = await checkout();
    const config = await git(['config', '--list', '--local'], { cwd: c.dir });
    expect(config).not.toMatch(/secret|authorization/i);
  });

  it('rejects checkout ids that are not uuids', async () => {
    const { cleanupCheckout } = createCheckoutActivities(deps());
    await expect(cleanupCheckout({ checkoutId: '../../etc' })).rejects.toThrow(
      /Invalid checkout id/,
    );
  });

  it('empties the work folder of old checkouts only', async () => {
    await checkout();
    await mkdir(join(github.workDir, 'keep'));
    await prepareWorkDir(github.workDir);
    await expect(readdir(github.workDir)).resolves.toEqual(['keep']);
  });
});

describe('changeBranch', () => {
  it('makes safe, distinct branch names', () => {
    expect(changeBranch('write-files', 'my-run')).toBe(
      'backstage/write-files/my-run',
    );
    expect(changeBranch('x', 'a b')).toMatch(/^backstage\/x\/a-b-[0-9a-f]{8}$/);
    expect(changeBranch('x', 'a b')).not.toBe(changeBranch('x', 'a/b'));
  });
});

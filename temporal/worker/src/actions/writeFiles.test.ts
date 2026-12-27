import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFilesAction } from './writeFiles';

describe('write-files', () => {
  let root: string;
  let dir: string;
  const run = (files: any[]) =>
    writeFilesAction.run(
      { dir } as any,
      writeFilesAction.params.parse({ files }),
    );

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'write-files-'));
    dir = join(root, 'repo');
    await mkdir(join(dir, '.git'), { recursive: true });
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it('creates, replaces and deletes files', async () => {
    await writeFile(join(dir, 'old'), 'x');
    await writeFile(join(dir, 'same'), 'x');
    await run([
      { path: 'a/b/c.md', content: 'hi' },
      { path: 'same', content: 'y' },
      { path: 'old', delete: true },
    ]);
    await expect(readFile(join(dir, 'a/b/c.md'), 'utf8')).resolves.toBe('hi');
    await expect(readFile(join(dir, 'same'), 'utf8')).resolves.toBe('y');
    expect((await readdir(dir)).sort()).toEqual(['.git', 'a', 'same']);
  });

  it.each(['../x', '/etc/x', 'a/../../x', '.git/config', '.GIT/x', 'a//b'])(
    'rejects %s',
    async path => {
      await expect(run([{ path, content: 'x' }])).rejects.toThrow(
        /Invalid path/,
      );
    },
  );

  it('does not follow symlinks', async () => {
    await symlink(root, join(dir, 'out'));
    await symlink(join(root, 'target'), join(dir, 'file'));
    for (const path of ['out/x', 'file']) {
      await expect(run([{ path, content: 'x' }])).rejects.toThrow(/symlink/);
    }
    expect(await readdir(root)).toEqual(['repo']);
  });
});

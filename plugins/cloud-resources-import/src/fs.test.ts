import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyPlanToDirectory, readRepoFiles } from './fs';
import { ImportPlan } from './plan';

describe('local checkouts', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cloud-import-'));
    await mkdir(join(dir, 'cloud-resources/aws/prod/bucket'), {
      recursive: true,
    });
    await writeFile(
      join(dir, 'cloud-resources/aws/prod/bucket/a.yaml'),
      'a: 1\n',
    );
    await writeFile(join(dir, 'cloud-resources/README.md'), '# notes\n');
    await writeFile(join(dir, 'other.yaml'), 'b: 2\n');
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('reads the YAML files under the path', async () => {
    expect(await readRepoFiles(dir, 'cloud-resources')).toEqual([
      { path: 'cloud-resources/aws/prod/bucket/a.yaml', content: 'a: 1\n' },
    ]);
  });

  it('reads a missing folder as empty', async () => {
    expect(await readRepoFiles(dir, 'nope')).toEqual([]);
  });

  it('writes and deletes files', async () => {
    const base = { key: 'k', name: 'n', vendor: 'aws', type: 'bucket' };
    const plan: ImportPlan = {
      configName: 'test',
      changes: [
        {
          ...base,
          action: 'delete',
          path: 'cloud-resources/aws/prod/bucket/a.yaml',
        },
        {
          ...base,
          action: 'create',
          path: 'cloud-resources/aws/prod/queue/q.yaml',
          content: 'q: 1\n',
          unresolved: [],
        },
      ],
      failedScopes: [],
      keptFiles: [],
      skipped: [],
      warnings: [],
    };
    await applyPlanToDirectory(plan, dir);
    expect(await readRepoFiles(dir, 'cloud-resources')).toEqual([
      { path: 'cloud-resources/aws/prod/queue/q.yaml', content: 'q: 1\n' },
    ]);
    expect(await readFile(join(dir, 'other.yaml'), 'utf8')).toBe('b: 2\n');
  });

  it('refuses paths outside the checkout', async () => {
    await expect(readRepoFiles(dir, '../elsewhere')).rejects.toThrow(/outside/);
    const plan = {
      configName: 'test',
      changes: [
        {
          action: 'delete',
          path: '../escape.yaml',
          key: 'k',
          name: 'n',
          vendor: 'aws',
          type: 'bucket',
        },
      ],
      failedScopes: [],
      keptFiles: [],
      skipped: [],
      warnings: [],
    } as ImportPlan;
    await expect(applyPlanToDirectory(plan, dir)).rejects.toThrow(/outside/);
  });
});

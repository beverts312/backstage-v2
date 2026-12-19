import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { ImportPlan } from './plan';
import { RepoFile } from './repo';

function inside(root: string, path: string): string {
  const full = resolve(root, path);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error(`Refusing to touch ${path}: it is outside ${root}`);
  }
  return full;
}

/**
 * Read the YAML files under `path` in a local checkout of the entity repo.
 * A missing folder reads as no files.
 *
 * @param repoDir - the checkout's root
 * @param path - the config's `repo.path`
 * @returns the files, with paths from the repo root using `/`
 * @public
 */
export async function readRepoFiles(
  repoDir: string,
  path: string,
): Promise<RepoFile[]> {
  const root = resolve(repoDir);
  const start = inside(root, path);
  let entries;
  try {
    entries = await readdir(start, { recursive: true, withFileTypes: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const files: RepoFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.ya?ml$/i.test(entry.name)) continue;
    const full = join(entry.parentPath, entry.name);
    files.push({
      path: relative(root, full).split(sep).join(posix.sep),
      content: await readFile(full, 'utf8'),
    });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : Number(a.path > b.path)));
}

/**
 * Write a plan's changes to a local checkout: create and update files, and
 * delete the ones the plan deletes. Empty folders are left in place.
 *
 * @public
 */
export async function applyPlanToDirectory(
  plan: ImportPlan,
  repoDir: string,
): Promise<void> {
  const root = resolve(repoDir);
  for (const change of plan.changes) {
    const full = inside(root, change.path);
    if (change.action === 'delete') {
      await rm(full, { force: true });
    } else {
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, change.content, 'utf8');
    }
  }
}

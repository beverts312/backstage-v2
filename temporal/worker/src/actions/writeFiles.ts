import { lstat, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { RepoAction } from './registry';

const params = z.object({
  files: z
    .array(
      z.union([
        z.strictObject({ path: z.string().min(1), content: z.string() }),
        z.strictObject({ path: z.string().min(1), delete: z.literal(true) }),
      ]),
    )
    .min(1),
});

/** The file's full path, if it is safe to write to. */
async function safePath(root: string, path: string): Promise<string> {
  const parts = path.split('/');
  if (
    path.includes('\\') ||
    path.includes('\0') ||
    parts.some(p => p === '' || p === '.' || p === '..') ||
    parts.some(p => p.toLowerCase() === '.git')
  ) {
    throw new Error(`Invalid path: ${path}`);
  }
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) {
        throw new Error(`Refusing to write through a symlink: ${path}`);
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') break;
      throw e;
    }
  }
  return join(root, ...parts);
}

/** Creates, replaces and deletes files. */
export const writeFilesAction: RepoAction<z.infer<typeof params>> = {
  params,
  async run({ dir }, { files }) {
    for (const file of files) {
      const full = await safePath(dir, file.path);
      if ('delete' in file) {
        await rm(full, { force: true });
      } else {
        await mkdir(dirname(full), { recursive: true });
        await writeFile(full, file.content, 'utf8');
      }
    }
    return `Wrote or deleted ${files.length} file(s)`;
  },
};

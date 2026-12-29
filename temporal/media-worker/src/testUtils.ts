import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ConfigReader } from '@backstage/config';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import { createMediaStoresService } from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';

const exec = promisify(execFile);

/** Makes a file with ffmpeg's own test pictures and sounds. */
export async function makeMedia(path: string, ...args: string[]) {
  const inputs = args.flatMap(arg => arg.split(' '));
  await exec('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...inputs, path]);
}

/** What ffprobe says of a file on disk. */
export async function probe(path: string): Promise<any> {
  const { stdout } = await exec('ffprobe', [
    ...['-v', 'error', '-of', 'json', '-show_format', '-show_streams'],
    path,
  ]);
  return JSON.parse(stdout);
}

/** A folder store `nas` and a bucket store `archive`, and a folder to work in. */
export async function createStores() {
  const folder = await mkdtemp(join(tmpdir(), 'media-worker-'));
  const root = join(folder, 'nas');
  const workDir = join(folder, 'work');
  await mkdir(root);
  await mkdir(workDir);
  const config = new ConfigReader({
    s3: { buckets: [{ name: 'acme-media', allowedContentTypes: ['video/*'] }] },
    media: {
      stores: [
        { name: 'nas', type: 'file', root },
        { name: 'archive', type: 's3', bucket: 'acme-media' },
      ],
    },
  });
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
  return {
    root,
    workDir,
    stores,
    /** The input for a file, as it is now. */
    source: async (path: string, type: any = 'video', store = 'nas') => ({
      type,
      store,
      source: {
        path,
        etag: (await (await stores.store(store)).head(path))!.etag,
      },
    }),
    cleanup: () => rm(folder, { recursive: true, force: true }),
  };
}

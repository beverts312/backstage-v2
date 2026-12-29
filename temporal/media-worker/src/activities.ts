import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DeriveMediaInput,
  DeriveMediaResult,
  MediaStore,
  MediaStoresService,
  openMediaBucket,
} from '@beverts312/backstage-plugin-media-node';
import { StorageService } from '@beverts312/backstage-plugin-storage-node';
import { Context } from '@temporalio/activity';
import { ApplicationFailure } from '@temporalio/common';
import { MediaError, run, SAFE_INPUT } from './ffmpeg';
import { SourceServer } from './SourceServer';

/** Cancelling reaches an activity with a heartbeat, so keep this short. */
export const HEARTBEAT_INTERVAL_MS = 5_000;

/** What a thumbnail or proxy fits in, in pixels. */
const THUMBNAIL_SIZE = 640;
const PROXY_SIZE = 1280;

export interface ActivityOptions {
  stores: MediaStoresService;
  /** For stores that aren't in `stores`, but come with their bucket. */
  storage?: StorageService;
  workDir: string;
  timeoutMs: number;
  maxOutputBytes: number;
}

type Input = Pick<DeriveMediaInput, 'type' | 'store' | 'target' | 'source'>;

const RESULT = /^media-worker-[0-9a-f-]{36}\.\w+$/;

/** Makes the folder, and removes what the worker left there if it was killed. */
export async function prepareWorkDir(workDir: string) {
  await mkdir(workDir, { recursive: true });
  for (const name of await readdir(workDir)) {
    if (RESULT.test(name)) {
      await rm(join(workDir, name), { force: true });
    }
  }
}

/** Why something failed, for users to see. It isn't tried again. */
const problem = (message: string) =>
  ApplicationFailure.nonRetryable(message, 'MediaProblem');

/** Smaller if it doesn't fit, but never bigger. Videos need even sizes. */
const fit = (size: number, even: boolean) =>
  `scale='min(${size},iw)':'min(${size},ih)':force_original_aspect_ratio=decrease${
    even ? ':force_divisible_by=2' : ''
  }`;

export function createActivities(options: ActivityOptions) {
  const { stores, storage, workDir, timeoutMs, maxOutputBytes } = options;

  /** Its own config goes first, so that decides which keys it uses for a store. */
  async function openStore(name: string, target: Input['target']) {
    if ((await stores.listStores()).includes(name)) {
      return stores.store(name);
    }
    if (target && storage) {
      return openMediaBucket(storage, name, target);
    }
    throw new MediaError(
      target
        ? `The media worker has no storage credentials for store ${name}`
        : `The media worker has no store named ${name}`,
    );
  }

  /** Lets `work` read the source, and says what went wrong in a way for users. */
  async function withSource<T>(
    { store: name, target, source }: Input,
    work: (context: {
      store: MediaStore;
      input: string[];
      signal: AbortSignal;
    }) => Promise<T>,
  ): Promise<T> {
    const context = Context.current();
    context.heartbeat();
    const timer = setInterval(() => context.heartbeat(), HEARTBEAT_INTERVAL_MS);
    let server: SourceServer | undefined;
    try {
      const store = await openStore(name, target);
      const info = await store.head(source.path);
      if (!info) {
        throw new MediaError('The file is gone');
      }
      if (info.etag !== source.etag) {
        throw new MediaError('The file has changed in the meantime');
      }
      server = await SourceServer.start(store, source.path, info.size);
      return await work({
        store,
        input: [...SAFE_INPUT, '-i', server.url],
        signal: context.cancellationSignal,
      });
    } catch (error) {
      // Report a cancelled activity as cancelled, not failed.
      if (context.cancellationSignal.aborted) await context.cancelled;
      if (server?.failure) {
        throw server.failure; // The store, so it is worth another try.
      }
      throw error instanceof MediaError ? problem(error.message) : error;
    } finally {
      clearInterval(timer);
      await server?.stop();
    }
  }

  /** Has ffmpeg make a file, and puts it in the store if nothing is there yet. */
  async function make(
    input: Input,
    path: string,
    contentType: string,
    toArgs: (inputArgs: string[]) => string[],
  ): Promise<void> {
    await withSource(input, async ({ store, input: inputArgs, signal }) => {
      if (await store.head(path)) {
        return; // From an earlier try, or from someone else.
      }
      const extension = path.slice(path.lastIndexOf('.'));
      const file = join(workDir, `media-worker-${randomUUID()}${extension}`);
      try {
        await run(
          'ffmpeg',
          [
            '-nostdin',
            ...toArgs(inputArgs),
            // Where it was made, for one, is nothing for a copy that more people see.
            '-map_metadata',
            '-1',
            '-map_chapters',
            '-1',
            '-fs',
            String(maxOutputBytes),
            file,
          ],
          { signal, timeoutMs },
        );
        const { size } = await stat(file).catch(() => ({ size: 0 }));
        if (size === 0) {
          throw new MediaError('The file has no picture or sound to use');
        }
        // ffmpeg stops a bit before the limit, and doesn't say so.
        if (size >= maxOutputBytes * 0.99) {
          throw new MediaError(
            `The result is over the limit of ${maxOutputBytes / 1e9} GB`,
          );
        }
        await store.put(path, createReadStream(file), {
          contentType,
          ifMatch: null,
        });
      } catch (error) {
        const { name } = error as Error;
        if (name === 'ConflictError') {
          return; // Someone was faster. Theirs stays.
        }
        if (name === 'InputError' || name === 'ObjectTooLargeError') {
          throw new MediaError(
            `The result can't be put in store ${store.name}: its settings don't allow it`,
          );
        }
        throw error;
      } finally {
        await rm(file, { force: true });
      }
    });
  }

  return {
    /** Finds out what is in the source. Fails if there is nothing of its type. */
    async probeMedia(input: Input): Promise<DeriveMediaResult> {
      return withSource(input, async ({ input: inputArgs, signal }) => {
        const out = JSON.parse(
          await run(
            'ffprobe',
            ['-of', 'json', '-show_format', '-show_streams', ...inputArgs],
            { signal, timeoutMs },
          ),
        );
        const stream = (out.streams ?? []).find(
          (s: any) =>
            s.codec_type === (input.type === 'audio' ? 'audio' : 'video') &&
            !s.disposition?.attached_pic,
        );
        if (!stream) {
          throw new MediaError(
            `The file has no ${input.type === 'audio' ? 'sound' : 'picture'}`,
          );
        }
        const result: DeriveMediaResult = {};
        const duration = Number(out.format?.duration ?? stream.duration);
        if (input.type !== 'image' && duration > 0) {
          result.duration = Math.round(duration * 1000) / 1000;
        }
        if (stream.width > 0 && stream.height > 0) {
          const turned = (stream.side_data_list ?? []).some(
            (d: any) => Math.abs(d.rotation ?? 0) % 180 === 90,
          );
          result.width = turned ? stream.height : stream.width;
          result.height = turned ? stream.width : stream.height;
        }
        if (stream.codec_name) {
          result.codec = stream.codec_name;
        }
        return result;
      });
    },

    async makeThumbnail(
      input: Input & { path: string; duration?: number },
    ): Promise<void> {
      // A bit into it, as videos often start with black.
      const at = Math.min((input.duration ?? 0) / 10, 60);
      await make(input, input.path, 'image/jpeg', args => [
        ...(input.type === 'video' && at > 0 ? ['-ss', at.toFixed(3)] : []),
        ...args,
        '-map',
        '0:V:0',
        '-frames:v',
        '1',
        '-vf',
        `${fit(THUMBNAIL_SIZE, false)},format=yuvj420p`,
        '-c:v',
        'mjpeg',
        '-q:v',
        '4',
        '-f',
        'image2',
        '-update',
        '1',
      ]);
    },

    async makeProxy(input: Input & { path: string }): Promise<void> {
      const audio = ['-c:a', 'aac', '-b:a', '160k', '-ac', '2'];
      // So that it plays before all of it has loaded.
      const mp4 = ['-movflags', '+faststart', '-f', 'mp4'];
      await (input.type === 'audio'
        ? make(input, input.path, 'audio/mp4', args => [
            ...args,
            '-map',
            '0:a:0',
            ...audio,
            ...mp4,
          ])
        : make(input, input.path, 'video/mp4', args => [
            ...args,
            '-map',
            '0:V:0',
            '-map',
            '0:a:0?',
            '-vf',
            `${fit(PROXY_SIZE, true)},format=yuv420p`,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            ...audio,
            ...mp4,
          ]));
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, stat, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  MEDIA_WORKFLOW_PROBLEM,
  type MediaFile,
  type MediaRunInfo,
  type MediaWorkflowInput,
} from '@beverts312/backstage-plugin-media-common';
import { Context } from '@temporalio/activity';
import { ApplicationFailure } from '@temporalio/common';
import { BackstageRun } from './BackstageRun';
import { MediaError, run, SAFE_INPUT, safeImageInput } from './ffmpeg';
import { findLocal, readLocal } from './localFile';
import { Extracted, fromExif, fromProbe } from './metadata';
import { SourceServer } from './SourceServer';

/** Cancelling reaches an activity with a heartbeat, so keep this short. */
export const HEARTBEAT_INTERVAL_MS = 5_000;

/** What the results fit in, in pixels. */
const THUMBNAIL_SIZE = 640;
const VIDEO_PROXY_SIZE = 1280;
const IMAGE_PROXY_SIZE = 2048;
/** Images are copied to the disk first, unless they are on this machine. */
const MAX_IMAGE_BYTES = 1e9;

export interface ActivityOptions {
  backstageUrl: string;
  backstageToken: string;
  workDir: string;
  timeoutMs: number;
  maxOutputBytes: number;
}

const FILE = /^media-worker-[0-9a-f-]{36}(\.\w+)?$/;

/** Makes the folder, and removes what the worker left there if it was killed. */
export async function prepareWorkDir(workDir: string) {
  await mkdir(workDir, { recursive: true });
  for (const name of await readdir(workDir)) {
    if (FILE.test(name)) {
      await rm(join(workDir, name), { force: true });
    }
  }
}

/** Smaller if it doesn't fit, but never bigger. Videos need even sizes. */
const fit = (size: number, even = false) =>
  `scale='min(${size},iw)':'min(${size},ih)':force_original_aspect_ratio=decrease${
    even ? ':force_divisible_by=2' : ''
  }`;

/** Turns a picture as its EXIF orientation says. */
const TURNS: Record<number, string[]> = {
  2: ['hflip'],
  3: ['hflip', 'vflip'],
  4: ['vflip'],
  5: ['transpose=0'],
  6: ['transpose=1'],
  7: ['transpose=3'],
  8: ['transpose=2'],
};

/** Has white where the picture is see-through, as JPEG has no such thing. */
const ON_WHITE =
  'format=rgba,split[a][b];[a]drawbox=c=white:t=fill:replace=1[c];[c][b]overlay=format=auto';
const CAN_BE_SEE_THROUGH = ['image/gif', 'image/png', 'image/webp'];

const EXIF_TAGS = [
  'FileType',
  'ImageWidth',
  'ImageHeight',
  'Orientation',
  'Make',
  'Model',
  'LensModel',
  'DateTimeOriginal',
  'OffsetTimeOriginal',
  'CreateDate',
  'OffsetTimeDigitized',
  // These have north and south in their sign.
  'Composite:GPSLatitude',
  'Composite:GPSLongitude',
  'Composite:GPSAltitude',
  'ExposureTime',
  'FNumber',
  'ISO',
  'FocalLength',
  'FocalLengthIn35mmFormat',
  'Flash',
  // From EXIF, XMP and IPTC, which each have names of their own.
  ...['Artist', 'Creator', 'By-line'],
  ...['Copyright', 'Rights'],
  ...['ImageDescription', 'Description', 'Caption-Abstract'],
  ...['Keywords', 'Subject'],
  ...['Software', 'CreatorTool'],
];

/** No embedded data, such as where it was made, in a copy. */
const CLEAN = ['-map_metadata', '-1', '-map_chapters', '-1'];

interface Job {
  backstage: BackstageRun;
  info: MediaRunInfo;
  index: number;
  source: MediaFile;
  size: number;
  etag: string;
  /** Where the source is on this machine, if it is. */
  local?: string;
  /** Reads all of the source, or a range of it, which includes both ends. */
  read: (range?: { start: number; end: number }) => Promise<Readable>;
  signal: AbortSignal;
  /** Gives a path in the work folder. The file is deleted when the activity ends. */
  temp: (extension?: string) => string;
  exec: (command: Parameters<typeof run>[0], args: string[]) => Promise<string>;
  /** Has `work` read the source with ffmpeg or ffprobe, for audio and video. */
  streaming: <T>(work: (input: string[]) => Promise<T>) => Promise<T>;
}

export function createActivities(options: ActivityOptions) {
  const { workDir, timeoutMs, maxOutputBytes } = options;

  /** Finds the source, and says what goes wrong in a way for users. */
  async function withSource(
    input: MediaWorkflowInput,
    work: (job: Job) => Promise<void>,
  ): Promise<void> {
    const context = Context.current();
    const signal = context.cancellationSignal;
    context.heartbeat();
    const timer = setInterval(() => context.heartbeat(), HEARTBEAT_INTERVAL_MS);
    const files: string[] = [];
    try {
      const backstage = new BackstageRun(
        options.backstageUrl,
        options.backstageToken,
        input.run,
        signal,
      );
      const info = await backstage.getInfo();
      const { source: index } = info;
      if (index === undefined) {
        throw new MediaError('The asset has no file that can be used for this');
      }
      const { size, etag } = await backstage.head(index);
      if (!size) {
        throw new MediaError('The file is empty');
      }
      const source = info.files[index];
      const local =
        info.sourceFolder === undefined
          ? undefined
          : await findLocal(info.sourceFolder, source.path, etag);
      context.log.info(
        local ? 'Reading the file in place' : 'Reading the file from Backstage',
      );
      const read: Job['read'] = range =>
        local
          ? readLocal(local, etag, range)
          : backstage.read(index, etag, range);
      const exec: Job['exec'] = (command, args) =>
        run(command, args, { signal, timeoutMs });
      await work({
        ...{ backstage, info, index, source, size, etag, local, read },
        ...{ signal, exec },
        temp: (extension = '') => {
          const path = join(
            workDir,
            `media-worker-${randomUUID()}${extension}`,
          );
          files.push(path);
          return path;
        },
        streaming: async use => {
          const server = await SourceServer.start(size, read);
          try {
            return await use([...SAFE_INPUT, '-i', server.url]);
          } catch (error) {
            throw server.failure ?? error;
          } finally {
            await server.stop();
          }
        },
      });
    } catch (error) {
      // Report a cancelled activity as cancelled, not failed.
      if (signal.aborted) await context.cancelled;
      throw error instanceof MediaError
        ? ApplicationFailure.nonRetryable(error.message, MEDIA_WORKFLOW_PROBLEM)
        : error;
    } finally {
      clearInterval(timer);
      await Promise.all(files.map(file => rm(file, { force: true })));
    }
  }

  /** Gives a path without anything from the file's own name, for the programs. */
  async function toDisk({ backstage, index, size, etag, local, temp }: Job) {
    if (size > MAX_IMAGE_BYTES) {
      throw new MediaError('The image is too big');
    }
    const path = temp();
    if (local) {
      // Deleting this leaves the file itself.
      await symlink(local, path);
    } else {
      await backstage.download(index, etag, path);
    }
    return path;
  }

  /** The SHA-256 of all of the source, without keeping any of it. */
  async function hashOf({ size, signal }: Job, body: Readable) {
    const hash = createHash('sha256');
    let read = 0;
    await pipeline(
      body,
      async (chunks: AsyncIterable<Buffer>) => {
        for await (const chunk of chunks) {
          hash.update(chunk);
          read += chunk.length;
        }
      },
      { signal },
    );
    if (read !== size) {
      throw new Error(`Got ${read} bytes of a file with ${size}`);
    }
    return hash.digest('hex');
  }

  async function readExif(job: Job, path: string) {
    const out = await job.exec('exiftool', [
      ...['-j', '-n', ...EXIF_TAGS.map(tag => `-${tag}`)],
      path,
    ]);
    return JSON.parse(out)[0] as Record<string, any>;
  }

  /** The arguments to read an image, and the filters to show it as it should be. */
  async function openImage(job: Job): Promise<[string[], string[]]> {
    let path = await toDisk(job);
    let { mimeType } = job.source;
    let turn: string[] = [];
    if (mimeType === 'image/heic' || mimeType === 'image/avif') {
      // ffmpeg may only see one tile of these. This also turns them.
      const converted = job.temp('.png');
      await job.exec('heif-convert', [path, converted]);
      path = converted;
      mimeType = 'image/png';
    } else {
      turn = TURNS[Number((await readExif(job, path)).Orientation)] ?? [];
    }
    const input = safeImageInput(mimeType);
    if (!input) {
      throw new MediaError(
        `Pictures can't be made of ${mimeType} files. Metadata still works`,
      );
    }
    return [
      ['-noautorotate', ...input, '-i', path],
      [...turn, ...(CAN_BE_SEE_THROUGH.includes(mimeType) ? [ON_WHITE] : [])],
    ];
  }

  /** Has ffmpeg make a file, and adds it to the asset. */
  async function make(
    job: Job,
    file: Pick<MediaFile, 'role' | 'mimeType'>,
    args: string[],
  ) {
    const path = job.temp(file.mimeType === 'image/jpeg' ? '.jpg' : '.mp4');
    await job.exec('ffmpeg', [
      ...args,
      ...CLEAN,
      ...['-fs', String(maxOutputBytes)],
      path,
    ]);
    const { size } = await stat(path).catch(() => ({ size: 0 }));
    if (size === 0) {
      throw new MediaError('The file has no picture to use');
    }
    // ffmpeg stops a bit before the limit, and doesn't say so.
    if (size >= maxOutputBytes * 0.99) {
      throw new MediaError(
        `The result is over the limit of ${maxOutputBytes / 1e9} GB`,
      );
    }
    const probed = JSON.parse(
      await job.exec('ffprobe', ['-of', 'json', '-show_streams', path]),
    );
    const { width, height, codec_name: codec } = probed.streams[0];
    // The codec of a JPEG says nothing new.
    const isVideo = file.mimeType.startsWith('video/');
    await job.backstage.upload(path, {
      ...{ ...file, width, height },
      ...(isVideo && { codec }),
    });
  }

  /** Makes a JPEG of an image, or of a frame of a video. */
  async function makePicture(
    job: Job,
    role: 'proxy' | 'thumbnail',
    max: number,
    quality: string,
  ) {
    const jpeg = (input: string[], filters: string[]) =>
      make(job, { role, mimeType: 'image/jpeg' }, [
        ...input,
        ...['-map', '0:V:0', '-frames:v', '1'],
        ...['-vf', [...filters, fit(max), 'format=yuvj420p'].join(',')],
        ...['-c:v', 'mjpeg', '-q:v', quality],
        ...['-f', 'image2', '-update', '1'],
      ]);
    if (job.info.type === 'image') {
      await jpeg(...(await openImage(job)));
      return;
    }
    await job.streaming(async input => {
      const { duration = 0 } = (await probe(job, input)) ?? {};
      // A bit into it, as videos often start with black.
      const at = Math.min(duration / 10, 60);
      await jpeg([...(at > 0 ? ['-ss', at.toFixed(3)] : []), ...input], []);
    });
  }

  async function probe(
    { exec, info: { type } }: Job,
    input: string[],
  ): Promise<Extracted | undefined> {
    const out = await exec('ffprobe', [
      ...['-of', 'json', '-show_format', '-show_streams'],
      ...input,
    ]);
    return fromProbe(type === 'audio' ? 'audio' : 'video', JSON.parse(out));
  }

  return {
    async makeProxy(input: MediaWorkflowInput): Promise<void> {
      await withSource(input, async job => {
        if (job.info.type === 'image') {
          await makePicture(job, 'proxy', IMAGE_PROXY_SIZE, '3');
          return;
        }
        if (job.info.type === 'audio') {
          throw new MediaError('Proxies are only for images and video');
        }
        await job.streaming(source =>
          make(job, { role: 'proxy', mimeType: 'video/mp4' }, [
            ...source,
            ...['-map', '0:V:0', '-map', '0:a:0?'],
            ...['-vf', `${fit(VIDEO_PROXY_SIZE, true)},format=yuv420p`],
            ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'],
            ...['-c:a', 'aac', '-b:a', '160k', '-ac', '2'],
            // So that it plays before all of it has loaded.
            ...['-movflags', '+faststart', '-f', 'mp4'],
          ]),
        );
      });
    },

    async makeThumbnail(input: MediaWorkflowInput): Promise<void> {
      await withSource(input, async job => {
        if (job.info.type === 'audio') {
          throw new MediaError('Thumbnails are only for images and video');
        }
        await makePicture(job, 'thumbnail', THUMBNAIL_SIZE, '4');
      });
    },

    async extractMetadata(input: MediaWorkflowInput): Promise<void> {
      await withSource(input, async job => {
        const { backstage, info, size, source } = job;
        const copy = info.type === 'image' ? await toDisk(job) : undefined;
        const found = copy
          ? fromExif(await readExif(job, copy))
          : await job.streaming(from => probe(job, from));
        if (!found) {
          throw new MediaError(
            `The file has no ${info.type === 'audio' ? 'sound' : 'picture'}`,
          );
        }
        // Last, as it takes the longest, so a broken file fails before it.
        const sha256 = await hashOf(
          job,
          // A copy is all here already, and can't change.
          copy && !job.local ? createReadStream(copy) : await job.read(),
        );
        const { file, metadata, ...rest } = found;
        const { store, path } = source;
        const hasMetadata = Object.values(metadata).some(
          value => value !== undefined,
        );
        await backstage.setMetadata({
          file: { store, path, size, sha256, ...file },
          ...rest,
          ...(hasMetadata && { metadata }),
        });
      });
    },
  };
}

export type Activities = ReturnType<typeof createActivities>;

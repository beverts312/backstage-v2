import { spawn } from 'node:child_process';
import { constants, setPriority } from 'node:os';

/** A problem with the file or a limit. Trying again would not help. */
export class MediaError extends Error {}

const MAX_OUTPUT = 1024 * 1024;

/**
 * Only real media formats. Others, such as playlists, can have ffmpeg read other files or
 * addresses. These names are those of ffmpeg's demuxers.
 */
const FORMATS = [
  'mov,mp4,m4a,3gp,3g2,mj2',
  'matroska,webm',
  'mxf',
  'mpegts',
  'mpeg',
  'avi',
  'aac',
  'aiff',
  'flac',
  'mp3',
  'ogg',
  'wav',
  'w64',
].join(',');

/** Has to be right before the `-i` of audio or video that isn't trusted. */
export const SAFE_INPUT = [
  '-protocol_whitelist',
  'http,tcp',
  '-format_whitelist',
  FORMATS,
  '-max_pixels',
  String(300_000_000),
];

/** The demuxers of images. */
const IMAGE_FORMATS: Record<string, string> = {
  'image/bmp': 'bmp_pipe',
  'image/gif': 'gif',
  'image/jpeg': 'jpeg_pipe',
  'image/png': 'png_pipe',
  'image/tiff': 'tiff_pipe',
  'image/webp': 'webp_pipe',
};

/** The same for an image on this disk. Undefined if ffmpeg can't read the type. */
export function safeImageInput(mimeType: string): string[] | undefined {
  const format = IMAGE_FORMATS[mimeType];
  return format
    ? [
        ...['-protocol_whitelist', 'file', '-f', format],
        ...['-max_pixels', String(300_000_000)],
      ]
    : undefined;
}

/** What ffmpeg says after most problems, whatever they are. */
const VAGUE = /^(Invalid data found when processing input|Conversion failed!)$/;

/** The last thing of use that ffmpeg said, without addresses. */
export function toReason(stderr: string): string {
  const lines = stderr
    .split('\n')
    .map(line =>
      line
        .replace(/^(\[[^\]]*\]\s*)+/, '')
        .replace(/\S*http:\/\/127\.0\.0\.1\S*?(:\s|$)/g, '')
        .replace(/(\/[^\s/:]+){2,}/g, '…')
        .trim(),
    )
    .filter(line => line && !/^Last message repeated/.test(line));
  const reason = lines.filter(line => !VAGUE.test(line)).at(-1) ?? lines.at(-1);
  return (reason ?? 'it gave no reason').slice(0, 200);
}

/** How each says nothing but errors. */
const QUIET = {
  exiftool: ['-q'],
  ffmpeg: ['-hide_banner', '-v', 'error', '-nostdin'],
  ffprobe: ['-hide_banner', '-v', 'error'],
  'heif-convert': [] as string[],
};

/** Runs a program, and gives what it writes to stdout. */
export async function run(
  command: keyof typeof QUIET,
  args: string[],
  options: { signal: AbortSignal; timeoutMs: number },
): Promise<string> {
  const { signal, timeoutMs } = options;
  signal.throwIfAborted();
  const child = spawn(command, [...QUIET[command], ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (child.pid) {
    try {
      // Everything else on the machine goes first.
      setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // It has ended already.
    }
  }
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => {
    if (stdout.length < MAX_OUTPUT) stdout += chunk;
  });
  child.stderr.on('data', chunk => {
    stderr = (stderr + chunk).slice(-MAX_OUTPUT);
  });
  let timedOut = false;
  const kill = () => child.kill('SIGKILL');
  const timer = setTimeout(() => {
    timedOut = true;
    kill();
  }, timeoutMs);
  signal.addEventListener('abort', kill);
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject).once('close', resolve);
    });
    signal.throwIfAborted();
    if (timedOut) {
      throw new MediaError(
        `It took longer than ${Math.round(timeoutMs / 6000) / 10} minutes`,
      );
    }
    if (code === null) {
      // Killed by something else, such as for its use of memory.
      throw new Error(`${command} was killed`);
    }
    if (code !== 0) {
      throw new MediaError(`The file can't be read: ${toReason(stderr)}`);
    }
    return stdout;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', kill);
  }
}

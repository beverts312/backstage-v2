import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { MockActivityEnvironment } from '@temporalio/testing';
import { createActivities } from './activities';
import { findLocal, readLocal } from './localFile';

/** With the programs of the worker's image. CI installs them. */
const exec = promisify(execFile);
const input = { asset: 'mediaasset:default/a', workflow: 'x', run: 'the-run' };
const TOKEN = 'secret-token';

let folder: string;
let server: Server;
/** What the fake Backstage has, and what it got. */
let source: {
  type: string;
  mimeType: string;
  body: Buffer;
  etag?: string;
  /** What it gives without a range, if that isn't all of it. */
  cut?: Buffer;
  /** Where Backstage has it, if that isn't a bucket. */
  sourceFolder?: string;
};
/** How often the worker read the file from Backstage. */
let reads: number;
let uploads: Array<{ url: URL; type?: string; body: Buffer }>;
let metadata: any;
let refuse: { status: number; message: string } | undefined;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'media-worker-test-'));
  server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(401).end();
      return;
    }
    const path = url.pathname.replace('/api/media/runs/the-run', '');
    if (path === '') {
      const { type, mimeType, sourceFolder } = source;
      const file = { role: 'original', store: 'raw', path: 'a', mimeType };
      res.end(JSON.stringify({ type, files: [file], source: 0, sourceFolder }));
    } else if (path === '/files/0') {
      const all = source.body;
      if (req.method === 'GET') reads++;
      const [, from, to] =
        /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '') ?? [];
      const whole = (req.method === 'GET' && source.cut) || all;
      const part = from ? all.subarray(Number(from), Number(to) + 1) : whole;
      res.writeHead(from ? 206 : 200, {
        ETag:
          source.sourceFolder || req.method === 'GET'
            ? source.etag ?? '"1"'
            : '"1"',
        'Content-Length': part.length,
      });
      res.end(req.method === 'HEAD' ? undefined : part);
    } else if (refuse) {
      res
        .writeHead(refuse.status)
        .end(JSON.stringify({ error: { message: refuse.message } }));
    } else if (path === '/metadata') {
      metadata = JSON.parse(body.toString());
      res.writeHead(204).end();
    } else {
      uploads.push({ url, type: req.headers['content-type'], body });
      res.end('{}');
    }
  });
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
});

beforeEach(() => {
  uploads = [];
  reads = 0;
  metadata = undefined;
  refuse = undefined;
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await rm(folder, { recursive: true, force: true });
});

const sha256 = (body: Buffer) =>
  createHash('sha256').update(body).digest('hex');

async function run(
  name: 'makeProxy' | 'makeThumbnail' | 'extractMetadata',
  token = TOKEN,
) {
  const workDir = await mkdtemp(join(folder, 'work-'));
  const { port } = server.address() as AddressInfo;
  const activities = createActivities({
    ...{ backstageUrl: `http://127.0.0.1:${port}`, backstageToken: token },
    ...{ workDir, timeoutMs: 60_000, maxOutputBytes: 1e8 },
  });
  try {
    await new MockActivityEnvironment().run(activities[name], input);
  } finally {
    // Nothing stays, also after a failure.
    expect(await readdir(workDir)).toEqual([]);
  }
}

/** Makes a source with ffmpeg's own test pictures and sounds. */
async function make(
  file: string,
  type: string,
  mimeType: string,
  args: string,
  tags: string[] = [],
) {
  const path = join(folder, file);
  await exec('ffmpeg', [
    ...['-v', 'error', '-nostdin', '-y'],
    ...args.split(' '),
    path,
  ]);
  if (tags.length) {
    await exec('exiftool', ['-q', '-overwrite_original', ...tags, path]);
  }
  source = { type, mimeType, body: await readFile(path) };
  return path;
}

/** The size and average colour of the corners of an uploaded picture. */
async function look() {
  const [{ url, type, body }] = uploads;
  const path = join(folder, 'result');
  await writeFile(path, body);
  const { stdout } = await exec('ffprobe', [
    ...['-v', 'error', '-of', 'json', '-show_streams', '-show_format'],
    path,
  ]);
  const corner = async (x: string, y: string) => {
    const { stdout: pixel } = await exec(
      'ffmpeg',
      [
        ...['-v', 'error', '-nostdin', '-i', path, '-frames:v', '1'],
        ...['-vf', `crop=16:16:${x}:${y},scale=1:1`],
        ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      ],
      { encoding: 'buffer' },
    );
    const [r, g, b] = pixel;
    if (r > 200 && g > 200 && b > 200) return 'white';
    if (r > 150 && g < 100) return 'red';
    if (b > 150 && r < 100) return 'blue';
    return `${r},${g},${b}`;
  };
  const { stdout: tags } = await exec('exiftool', ['-j', '-n', path]);
  return {
    ...{ url, type, corner, tags: JSON.parse(tags)[0] },
    probed: JSON.parse(stdout),
  };
}

/** Red on the left and blue on the right. */
const HALVES =
  '-f lavfi -i color=red:s=400x600 -f lavfi -i color=blue:s=400x600 -filter_complex hstack -frames:v 1';

describe('images', () => {
  const GPS = [
    ...['-GPSLatitude=33.5', '-GPSLatitudeRef=S'],
    ...['-GPSLongitude=151.25', '-GPSLongitudeRef=E'],
  ];

  it('turns a photo, makes it smaller, and leaves out where it was', async () => {
    await make('a.jpg', 'image', 'image/jpeg', HALVES, [
      ...['-Orientation#=6', '-Make=Google', '-Model=Pixel', ...GPS],
    ]);
    await run('makeThumbnail');
    const { corner, probed, tags, type, url } = await look();
    expect(url.pathname).toMatch(/outputs\/thumbnail$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      ...{ width: '480', height: '640' },
    });
    expect(type).toBe('image/jpeg');
    expect(probed.streams[0]).toMatchObject({ width: 480, height: 640 });
    // A quarter turn to the right has the left at the top.
    expect(await corner('0', '0')).toBe('red');
    expect(await corner('0', 'ih-16')).toBe('blue');
    expect(tags).not.toHaveProperty('GPSLatitude');
    expect(tags).not.toHaveProperty('Make');
    expect(tags.Orientation ?? 1).toBe(1);
  });

  it('does not make a small one bigger', async () => {
    await make('b.png', 'image', 'image/png', HALVES);
    await run('makeProxy');
    const { probed, url } = await look();
    expect(url.pathname).toMatch(/outputs\/proxy$/);
    expect(probed.streams[0]).toMatchObject({ width: 800, height: 600 });
  });

  it('has white where a picture is see-through', async () => {
    await make(
      'c.png',
      'image',
      'image/png',
      '-f lavfi -i color=red@0.0:s=100x100,format=rgba -frames:v 1',
    );
    await run('makeProxy');
    expect(await (await look()).corner('0', '0')).toBe('white');
  });

  it.each(['avif', 'heic'])('reads all tiles of %s', async extension => {
    const jpeg = await make('d.jpg', 'image', 'image/jpeg', HALVES);
    const path = join(folder, `d.${extension}`);
    await exec('heif-enc', [
      ...(extension === 'avif' ? ['-A'] : []),
      ...[jpeg, '-o', path],
    ]);
    source = {
      ...{ type: 'image', mimeType: `image/${extension}` },
      body: await readFile(path),
    };
    await run('makeProxy');
    const { corner, probed } = await look();
    expect(probed.streams[0]).toMatchObject({ width: 800, height: 600 });
    expect(await corner('0', '0')).toBe('red');
    expect(await corner('iw-16', 'ih-16')).toBe('blue');
  });

  it('reads the metadata', async () => {
    await make('e.jpg', 'image', 'image/jpeg', HALVES, [
      ...['-Orientation#=8', '-Make=Google', '-Model=Pixel', ...GPS],
      ...['-DateTimeOriginal=2024:10:17 15:55:24', '-LensModel=Wide'],
      ...['-ExposureTime=1/250', '-FNumber=1.8', '-ISO=100', '-Flash#=0'],
      ...['-Artist=Jane', '-Keywords=beach', '-Keywords=sea'],
    ]);
    await run('extractMetadata');
    expect(metadata).toEqual({
      file: {
        ...{ store: 'raw', path: 'a', size: source.body.length },
        ...{ width: 600, height: 800, codec: 'jpeg' },
        sha256: sha256(source.body),
      },
      capturedAt: '2024-10-17',
      metadata: {
        ...{ camera: 'Google Pixel', lens: 'Wide' },
        ...{ orientation: 'portrait', resolution: 'Under 1 MP' },
        location: { latitude: -33.5, longitude: 151.25 },
        exposure: {
          ...{ shutterSpeed: 0.004, aperture: 1.8, iso: 100, flash: false },
        },
        credits: { creator: 'Jane', keywords: ['beach', 'sea'] },
      },
    });
  });
});

describe('video and audio', () => {
  const VIDEO =
    '-f lavfi -i testsrc=s=1920x1080:r=30:d=2 -f lavfi -i sine=d=2 -c:v libx264 -preset ultrafast -c:a aac';

  it('makes a proxy that browsers play', async () => {
    await make('a.mov', 'video', 'video/quicktime', VIDEO);
    await run('makeProxy');
    const { probed, type, url } = await look();
    expect(type).toBe('video/mp4');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      ...{ width: '1280', height: '720', codec: 'h264' },
    });
    expect(probed.streams).toMatchObject([
      { codec_name: 'h264', width: 1280, pix_fmt: 'yuv420p' },
      { codec_name: 'aac' },
    ]);
    expect(Number(probed.format.duration)).toBeCloseTo(2, 0);
  }, 60_000);

  it('makes a thumbnail, and reads the metadata', async () => {
    await make(
      'b.mov',
      'video',
      'video/quicktime',
      `${VIDEO} -metadata creation_time=2024-10-17T22:55:24Z`,
    );
    await run('makeThumbnail');
    expect((await look()).probed.streams[0]).toMatchObject({
      ...{ width: 640, height: 360 },
    });
    await run('extractMetadata');
    expect(metadata).toMatchObject({
      file: {
        ...{ width: 1920, height: 1080, codec: 'h264' },
        sha256: sha256(source.body),
      },
      capturedAt: '2024-10-17T22:55:24Z',
      metadata: {
        ...{ frameRate: 30, audioCodec: 'aac', audioChannels: 1 },
        ...{ sampleRate: 44_100, resolution: '1080p' },
        color: { bitDepth: 8 },
      },
    });
    expect(metadata.duration).toBeCloseTo(2, 0);
  }, 60_000);

  it('reads the metadata of audio, and makes nothing else of it', async () => {
    await make(
      'c.mp3',
      'audio',
      'audio/mpeg',
      '-f lavfi -i sine=d=3 -metadata artist=Jane -metadata track=3/12',
    );
    await run('extractMetadata');
    expect(metadata).toMatchObject({
      file: { codec: 'mp3', sha256: sha256(source.body) },
      metadata: {
        ...{ audioChannels: 1, sampleRate: 44_100 },
        tags: { artist: 'Jane', track: 3 },
      },
    });
    expect(metadata.duration).toBeCloseTo(3, 0);
    await expect(run('makeProxy')).rejects.toThrow('only for images and video');
  });
});

describe('files on this machine', () => {
  const VIDEO = '-f lavfi -i testsrc=s=320x240:d=1 -c:v libx264';

  const etagOf = async (path: string) => {
    const { mtimeNs, size } = await stat(path, { bigint: true });
    return `"${mtimeNs.toString(16)}-${size.toString(16)}"`;
  };

  /** Has the source in a folder too, as the file `a`. */
  async function mount() {
    const sourceFolder = await mkdtemp(join(folder, 'nas-'));
    const path = join(sourceFolder, 'a');
    await writeFile(path, source.body);
    Object.assign(source, { sourceFolder, etag: await etagOf(path) });
    return path;
  }

  it.each([
    ['image', 'image/jpeg', 'n.jpg', HALVES],
    ['video', 'video/mp4', 'n.mp4', VIDEO],
  ])('reads an %s in place', async (type, mimeType, file, args) => {
    await make(file, type, mimeType, args);
    const path = await mount();
    await run('makeThumbnail');
    expect(uploads).toHaveLength(1);
    await run('extractMetadata');
    expect(metadata.file.sha256).toBe(sha256(source.body));
    expect(reads).toBe(0);
    expect(await readFile(path)).toEqual(source.body);
  });

  it('asks Backstage if it has another file', async () => {
    await make('o.jpg', 'image', 'image/jpeg', HALVES);
    await writeFile(await mount(), 'another');
    await run('makeThumbnail');
    expect(uploads).toHaveLength(1);
    expect(reads).toBe(1);
  });

  it('only finds the same file, and not through symlinks', async () => {
    const root = await mkdtemp(join(folder, 'nas-'));
    await mkdir(join(root, 'real'));
    const path = join(root, 'real', 'a');
    await writeFile(path, 'hello');
    await symlink(join(root, 'real'), join(root, 'linked'));
    await symlink(path, join(root, 'b'));
    const etag = await etagOf(path);
    expect(await findLocal(root, 'real/a', etag)).toMatch(/real\/a$/);
    for (const other of ['real/gone', 'real', 'linked/a', 'b']) {
      expect(await findLocal(root, other, etag)).toBeUndefined();
    }
    expect(await findLocal(root, 'real/a', '"1"')).toBeUndefined();
    expect(await findLocal(join(root, 'no'), 'a', etag)).toBeUndefined();
  });

  it('reads ranges, and stops if the file changes', async () => {
    const path = join(folder, 'changing');
    await writeFile(path, '0123456789');
    const etag = await etagOf(path);
    const part = await readLocal(path, etag, { start: 2, end: 4 });
    expect(Buffer.concat(await part.toArray()).toString()).toBe('234');
    await writeFile(path, 'changed');
    await expect(readLocal(path, etag)).rejects.toThrow(
      'changed in the meantime',
    );
  });
});

describe('problems', () => {
  const problem = { type: 'MediaProblem', nonRetryable: true };

  it.each([
    ['image', 'image/jpeg'],
    ['video', 'video/mp4'],
  ])('says that a broken %s is broken', async (type, mimeType) => {
    source = { type, mimeType, body: Buffer.from('not what it says it is') };
    await expect(run('makeThumbnail')).rejects.toMatchObject(problem);
  });

  it('does not let a file have ffmpeg read others', async () => {
    source = {
      ...{ type: 'video', mimeType: 'video/mp4' },
      body: Buffer.from(
        '#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nfile:///etc/passwd\n#EXT-X-ENDLIST\n',
      ),
    };
    await expect(run('extractMetadata')).rejects.toMatchObject(problem);
    expect(metadata).toBeUndefined();
  });

  it('cannot make pictures of raw photos', async () => {
    await make('a.png', 'image', 'image/png', HALVES);
    source.mimeType = 'image/x-adobe-dng';
    await expect(run('makeProxy')).rejects.toThrow('image/x-adobe-dng');
  });

  it('stops if the file changes', async () => {
    await make('b.png', 'image', 'image/png', HALVES);
    source.etag = '"2"';
    await expect(run('makeProxy')).rejects.toThrow('changed in the meantime');
  });

  it('tries again if it did not get all of the file', async () => {
    await make('d.mp3', 'audio', 'audio/mpeg', '-f lavfi -i sine=d=1');
    source.cut = source.body.subarray(0, -10);
    const error: any = await run('extractMetadata').catch(e => e);
    expect(error.message).toMatch(/^Got \d+ bytes of a file with \d+$/);
    expect(error.nonRetryable).toBeFalsy();
    expect(metadata).toBeUndefined();
  });

  it('tries again only if that can help', async () => {
    await make('c.png', 'image', 'image/png', HALVES);
    await expect(run('makeProxy', 'wrong')).rejects.toMatchObject(problem);
    refuse = { status: 400, message: 'The bucket is public' };
    await expect(run('makeProxy')).rejects.toMatchObject({
      ...{ ...problem, message: 'The bucket is public' },
    });
    refuse = { status: 503, message: 'Later' };
    const error: any = await run('makeProxy').catch(e => e);
    expect(error.message).toBe('Later');
    expect(error.nonRetryable).toBeFalsy();
  });
});

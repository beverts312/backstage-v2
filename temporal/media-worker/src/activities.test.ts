import { copyFile, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { MockActivityEnvironment } from '@temporalio/testing';
import { openMediaBucket } from '@beverts312/backstage-plugin-media-node';
import {
  createInMemoryStorageService,
  StorageService,
} from '@beverts312/backstage-plugin-storage-node';
import { createActivities, prepareWorkDir } from './activities';
import { toReason } from './ffmpeg';
import { createStores, makeMedia, probe } from './testUtils';

jest.setTimeout(60_000);

const VIDEO = '-f lavfi -i testsrc2=s=1922x1082:d=3:r=10';
const SOUND = '-f lavfi -i sine=d=3';
const FAST = '-c:v libx264 -preset ultrafast -pix_fmt yuv420p';

let env: Awaited<ReturnType<typeof createStores>>;
beforeEach(async () => {
  env = await createStores();
});
afterEach(() => env.cleanup());

const run = (
  name: 'probeMedia' | 'makeThumbnail' | 'makeProxy',
  input: any,
  options: {
    timeoutMs?: number;
    maxOutputBytes?: number;
    storage?: StorageService;
  } = {},
  activityEnv = new MockActivityEnvironment(),
): Promise<any> =>
  activityEnv.run(
    createActivities({
      stores: env.stores,
      workDir: env.workDir,
      timeoutMs: 50_000,
      maxOutputBytes: 1e9,
      ...options,
    })[name] as any,
    input,
  );
const file = (path: string) => join(env.root, path);

describe('media activities', () => {
  it('makes a thumbnail and a proxy of a video that no browser plays', async () => {
    await makeMedia(
      file('a.mov'),
      `${VIDEO} ${SOUND} -c:v prores -c:a pcm_s16le`,
      '-metadata location=+52.37+004.89/ -metadata title=Secret',
    );
    const before = await readFile(file('a.mov'));
    const input = await env.source('a.mov');
    expect(await run('probeMedia', input)).toEqual({
      duration: 3,
      width: 1922,
      height: 1082,
      codec: 'prores',
    });
    await run('makeThumbnail', { ...input, path: 'thumb.jpg', duration: 3 });
    await run('makeProxy', { ...input, path: 'proxy.mp4' });

    const thumbnail = await probe(file('thumb.jpg'));
    expect(thumbnail.streams[0]).toMatchObject({
      codec_name: 'mjpeg',
      width: 640,
      height: 360,
    });
    const proxy = await probe(file('proxy.mp4'));
    expect(proxy.streams).toEqual([
      expect.objectContaining({
        codec_name: 'h264',
        pix_fmt: 'yuv420p',
        width: 1280,
        height: 720,
      }),
      expect.objectContaining({ codec_name: 'aac', channels: 2 }),
    ]);
    // Neither where it was made nor its title.
    expect(JSON.stringify(proxy)).not.toMatch(/52\.37|Secret/);
    // What a player needs first is at the start.
    const bytes = (await readFile(file('proxy.mp4'))).toString('latin1');
    expect(bytes.indexOf('moov')).toBeLessThan(bytes.indexOf('mdat'));
    expect((await readFile(file('a.mov'))).equals(before)).toBe(true);
    expect(await readdir(env.workDir)).toEqual([]);
  });

  it('turns video that was filmed upright, and leaves small ones small', async () => {
    await makeMedia(
      file('flat.mp4'),
      `-f lavfi -i testsrc2=s=322x180:d=1:r=10 ${FAST}`,
    );
    await makeMedia(
      file('up.mp4'),
      `-display_rotation 90 -i ${file('flat.mp4')} -c copy`,
    );
    const input = await env.source('up.mp4');
    expect(await run('probeMedia', input)).toMatchObject({
      width: 180,
      height: 322,
    });
    await run('makeProxy', { ...input, path: 'proxy.mp4' });
    await run('makeThumbnail', { ...input, path: 'thumb.jpg', duration: 1 });
    for (const path of ['proxy.mp4', 'thumb.jpg']) {
      expect((await probe(file(path))).streams[0]).toMatchObject({
        width: 180,
        height: 322,
      });
    }
  });

  it('handles audio, without taking its cover for a video', async () => {
    await makeMedia(
      file('cover.png'),
      '-f lavfi -i color=red:s=64x64 -frames:v 1',
    );
    await makeMedia(
      file('song.flac'),
      `${SOUND} -i ${file(
        'cover.png',
      )} -map 0 -map 1 -disposition:v attached_pic`,
    );
    const input = await env.source('song.flac', 'audio');
    expect(await run('probeMedia', input)).toEqual({
      duration: 3,
      codec: 'flac',
    });
    await run('makeProxy', { ...input, path: 'proxy.m4a' });
    const { streams } = await probe(file('proxy.m4a'));
    expect(streams.map((s: any) => s.codec_name)).toEqual(['aac']);
    await expect(
      run('probeMedia', await env.source('song.flac', 'video')),
    ).rejects.toThrow('The file has no picture');
  });

  it.each(['png', 'jpg', 'tiff', 'webp', 'gif', 'bmp'])(
    'makes a thumbnail of a %s',
    async extension => {
      await makeMedia(
        file(`a.${extension}`),
        '-f lavfi -i testsrc2=s=900x1200:d=1 -frames:v 1',
      );
      const input = await env.source(`a.${extension}`, 'image');
      const result = await run('probeMedia', input);
      expect(result).toMatchObject({ width: 900, height: 1200 });
      expect(result).not.toHaveProperty('duration');
      await run('makeThumbnail', { ...input, path: 'thumb.jpg' });
      expect((await probe(file('thumb.jpg'))).streams[0]).toMatchObject({
        width: 480,
        height: 640,
      });
    },
  );

  it('works in a bucket', async () => {
    await makeMedia(file('a.mp4'), `${VIDEO} ${FAST}`);
    await (
      await env.stores.store('archive')
    ).put('a.mp4', await readFile(file('a.mp4')), {
      contentType: 'video/mp4',
    });
    const input = await env.source('a.mp4', 'video', 'archive');
    await run('makeProxy', { ...input, path: 'proxy.mp4' });
    expect(
      (await (await env.stores.store('archive')).head('proxy.mp4'))!.size,
    ).toBeGreaterThan(1000);
    await expect(
      run('makeThumbnail', { ...input, path: 'thumb.jpg' }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      message:
        "The result can't be put in store archive: its settings don't allow it",
    });
  });

  it('never writes over a file', async () => {
    await makeMedia(file('a.mp4'), `${VIDEO} ${FAST}`);
    const input = await env.source('a.mp4');
    await writeFile(file('thumb.jpg'), 'mine');
    await run('makeThumbnail', { ...input, path: 'thumb.jpg' });
    expect(await readFile(file('thumb.jpg'), 'utf8')).toBe('mine');

    // Also not one that comes while it works.
    const store = await env.stores.store('nas');
    const head = store.head.bind(store);
    jest.spyOn(store, 'head').mockImplementation(async path => {
      const info = await head(path);
      if (path === 'proxy.mp4') await writeFile(file(path), 'mine');
      return info;
    });
    await run('makeProxy', { ...input, path: 'proxy.mp4' });
    expect(await readFile(file('proxy.mp4'), 'utf8')).toBe('mine');
  });

  it('says why a file cannot be used, without its address, and only tries once', async () => {
    await makeMedia(file('whole.mov'), `${VIDEO} ${FAST}`);
    await writeFile(
      file('cut.mov'),
      (await readFile(file('whole.mov'))).subarray(0, 50_000),
    );
    await writeFile(file('text.mp4'), 'not a video');
    for (const path of ['cut.mov', 'text.mp4']) {
      const input = await env.source(path);
      const error = await run('probeMedia', input).catch(e => e);
      expect(error).toMatchObject({ nonRetryable: true, type: 'MediaProblem' });
      expect(error.message).toMatch(/^The file can't be read: \w/);
      expect(error.message).not.toMatch(/http|127\.0/);
    }
    const input = await env.source('whole.mov');
    await copyFile(file('cut.mov'), file('whole.mov'));
    await expect(run('probeMedia', input)).rejects.toThrow('has changed');
    await expect(
      run('probeMedia', { ...input, store: 'other' }),
    ).rejects.toThrow('no store named other');
  });

  it("doesn't follow a playlist to another address or file", async () => {
    await makeMedia(file('real.mp4'), `${VIDEO} ${FAST}`);
    let asked = 0;
    const other = createServer((_req, res) => {
      asked += 1;
      res.end();
    }).listen(0, '127.0.0.1');
    await new Promise(resolve => other.once('listening', resolve));
    const { port } = other.address() as AddressInfo;
    const playlists = {
      'hls.mp4': `#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXTINF:3,\nhttp://127.0.0.1:${port}/a.ts\n#EXT-X-ENDLIST\n`,
      'concat.mp4': `ffconcat version 1.0\nfile '${file('real.mp4')}'\n`,
      // The one that ffmpeg follows if its format is allowed.
      'dash.mp4': `<?xml version="1.0"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT3S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">
  <Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1" codecs="avc1.4d401f">
    <BaseURL>http://127.0.0.1:${port}/a.mp4</BaseURL>
  </Representation></AdaptationSet></Period>
</MPD>`,
    };
    for (const [path, text] of Object.entries(playlists)) {
      await writeFile(file(path), text);
      const input = await env.source(path);
      await expect(run('probeMedia', input)).rejects.toThrow("can't be read");
      await expect(
        run('makeThumbnail', { ...input, path: 'thumb.jpg' }),
      ).rejects.toThrow("can't be read");
    }
    expect(asked).toBe(0);
    other.close();
  });

  it('keeps to its limits, and leaves nothing behind', async () => {
    await makeMedia(file('a.mp4'), `${VIDEO} ${FAST}`);
    const input = { ...(await env.source('a.mp4')), path: 'proxy.mp4' };
    await expect(
      run('makeProxy', input, { maxOutputBytes: 50_000 }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      message: expect.stringContaining('over the limit'),
    });
    await expect(
      run('makeProxy', input, { timeoutMs: 50 }),
    ).rejects.toMatchObject({
      nonRetryable: true,
      message: expect.stringContaining('It took longer than'),
    });
    const activityEnv = new MockActivityEnvironment();
    const cancelled = run('makeProxy', input, {}, activityEnv);
    setTimeout(() => activityEnv.cancel(), 100);
    await expect(cancelled).rejects.toMatchObject({ name: 'CancelledFailure' });
    await expect(stat(file('proxy.mp4'))).rejects.toThrow('ENOENT');
    expect(await readdir(env.workDir)).toEqual([]);
  });

  it('opens a bucket of the catalog with its own storage credentials', async () => {
    await makeMedia(file('a.mp4'), `${VIDEO} ${FAST}`);
    const storage = createInMemoryStorageService({ maxUploadBytes: 1e8 });
    const target = { vendor: 'google' as const, bucket: 'raw', path: 'in' };
    const store = await openMediaBucket(storage, 'raw', target);
    const { etag } = await store.put('a.mp4', await readFile(file('a.mp4')), {
      contentType: 'video/mp4',
    });
    const source = { path: 'a.mp4', etag };
    const input = { type: 'video', store: 'raw', target, source };
    await run('makeThumbnail', { ...input, path: 'thumb.jpg' }, { storage });
    expect(await store.head('thumb.jpg')).toBeDefined();
    await expect(run('probeMedia', input)).rejects.toMatchObject({
      nonRetryable: true,
      message: 'The media worker has no storage credentials for store raw',
    });
    // The worker's own config goes first.
    await expect(
      run('probeMedia', { ...input, store: 'nas' }, { storage }),
    ).rejects.toThrow('The file has changed in the meantime');
  });

  it('may be tried again if the store fails', async () => {
    await makeMedia(file('a.mp4'), `${VIDEO} ${FAST}`);
    const input = await env.source('a.mp4');
    jest
      .spyOn(await env.stores.store('nas'), 'read')
      .mockRejectedValue(new Error('unreachable'));
    const error = await run('probeMedia', input).catch(e => e);
    expect(error.message).toBe('unreachable');
    expect(error.nonRetryable).toBeUndefined();
  });
});

it('only removes its own files from the folder it works in', async () => {
  const own = 'media-worker-00000000-0000-0000-0000-000000000000.mp4';
  await writeFile(join(env.workDir, own), '');
  await writeFile(join(env.workDir, 'holiday.mp4'), '');
  await prepareWorkDir(env.workDir);
  expect(await readdir(env.workDir)).toEqual(['holiday.mp4']);
  await prepareWorkDir(join(env.workDir, 'new/folder'));
  expect(await readdir(join(env.workDir, 'new/folder'))).toEqual([]);
});

describe('toReason', () => {
  it.each([
    ['', 'it gave no reason'],
    [
      '[mov,mp4 @ 0x55] moov atom not found\nhttp://127.0.0.1:1/x: Invalid data found when processing input\n',
      'moov atom not found',
    ],
    [
      'http://127.0.0.1:1/x: Invalid data found when processing input',
      'Invalid data found when processing input',
    ],
    ['Error opening /tmp/work/abc.mp4: No space', 'Error opening …: No space'],
  ])('%j', (stderr, reason) => expect(toReason(stderr)).toBe(reason));
});

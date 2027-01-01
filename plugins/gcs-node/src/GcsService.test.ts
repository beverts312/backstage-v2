import { ConfigReader } from '@backstage/config';
import { ConflictError, NotFoundError } from '@backstage/errors';
import { Readable } from 'stream';
import { createInMemoryGcsService } from './createGcsService';
import { GcsServiceImpl } from './GcsServiceImpl';
import { InMemoryStorage } from './InMemoryStorage';
import { GcsBucket, GcsListOptions, GcsListResult } from './types';
import { ObjectTooLargeError } from './errors';

const service = () =>
  createInMemoryGcsService({
    config: new ConfigReader({
      gcs: {
        buckets: [
          { name: 'files', prefix: 'root' },
          { name: 'small', maxBytes: 5, allowedContentTypes: ['text/*'] },
        ],
      },
    }),
  });

async function readAll(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString();
}

async function listPages(
  bucket: GcsBucket,
  options: GcsListOptions,
): Promise<GcsListResult[]> {
  const pages: GcsListResult[] = [];
  let pageToken: string | undefined;
  do {
    const page = await bucket.list({ ...options, pageToken });
    pages.push(page);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return pages;
}

describe('GcsService', () => {
  it('refuses buckets that are not configured', () => {
    expect(() => service().bucket('nope')).toThrow(NotFoundError);
    expect(service().listBuckets()).toEqual(['files', 'small']);
  });

  it('writes, describes, reads and deletes objects under the prefix', async () => {
    const bucket = service().bucket('files');
    const info = await bucket.put('a/b.txt', Buffer.from('hello'), {
      contentType: 'text/plain',
      cacheControl: 'max-age=5',
      metadata: { owner: 'me' },
    });
    expect(info).toMatchObject({
      key: 'a/b.txt',
      size: 5,
      contentType: 'text/plain',
      cacheControl: 'max-age=5',
      metadata: { owner: 'me' },
    });
    expect(await bucket.head('a/b.txt')).toEqual(info);
    expect((await bucket.download('a/b.txt')).toString()).toBe('hello');
    expect(await readAll(await bucket.read('a/b.txt'))).toBe('hello');
    expect(
      await readAll(
        await bucket.read('a/b.txt', { range: { start: 1, end: 3 } }),
      ),
    ).toBe('ell');

    await bucket.delete('a/b.txt');
    await bucket.delete('a/b.txt');
    expect(await bucket.head('a/b.txt')).toBeUndefined();
  });

  it('deletes an object only as it was seen, if asked to', async () => {
    const bucket = service().bucket('files');
    const put = (text: string) =>
      bucket.put('x', Buffer.from(text), { contentType: 'text/plain' });
    const { etag: old } = await put('1');
    const { etag } = await put('2');
    await expect(bucket.delete('x', { ifMatch: old })).rejects.toThrow(
      ConflictError,
    );
    expect(await bucket.head('x')).toBeDefined();
    await bucket.delete('x', { ifMatch: etag });
    expect(await bucket.head('x')).toBeUndefined();
    await expect(bucket.delete('x', { ifMatch: etag })).rejects.toThrow(
      ConflictError,
    );
  });

  it('changes the etag when an object is replaced', async () => {
    const bucket = service().bucket('files');
    const first = await bucket.put('x', Buffer.from('1'), {
      contentType: 'text/plain',
    });
    const second = await bucket.put('x', Buffer.from('2'), {
      contentType: 'text/plain',
    });
    expect(second.etag).not.toBe(first.etag);
  });

  it('reports a missing object as NotFoundError', async () => {
    const bucket = service().bucket('files');
    await expect(bucket.download('gone')).rejects.toThrow(NotFoundError);
    await expect(readAll(await bucket.read('gone'))).rejects.toThrow(
      NotFoundError,
    );
  });

  it('keeps handles inside their prefix', async () => {
    const files = service().bucket('files');
    const sub = files.withPrefix('/sub');
    expect(sub.prefix).toBe('root/sub/');
    await sub.put('k', Buffer.from('v'), { contentType: 'text/plain' });
    expect(await files.head('sub/k')).toBeDefined();
    await expect(sub.head('../k')).rejects.toThrow(/Invalid key/);
    await expect(
      sub.put('../k', Buffer.from('v'), { contentType: 'a/b' }),
    ).rejects.toThrow(/Invalid key/);
    expect(() => sub.withPrefix('../..')).toThrow(/Invalid prefix/);
  });

  it('lists one folder level, relative to the prefix', async () => {
    const bucket = service().bucket('files');
    const put = (key: string) =>
      bucket.put(key, Buffer.from('x'), { contentType: 'text/plain' });
    await put('a.txt');
    await put('d/b.txt');
    await put('d/e/c.txt');
    const top = await bucket.list();
    expect(top.objects.map(o => o.key)).toEqual(['a.txt']);
    expect(top.prefixes).toEqual(['d/']);
    const d = await bucket.list({ prefix: 'd' });
    expect(d.objects.map(o => o.key)).toEqual(['d/b.txt']);
    expect(d.prefixes).toEqual(['d/e/']);
  });

  it('lists every folder below the prefix, over several pages', async () => {
    const files = service().bucket('files');
    const bucket = files.withPrefix('in');
    const put = (key: string) =>
      files.put(key, Buffer.from('x'), { contentType: 'text/plain' });
    for (const key of ['in/d/e/c', 'in/a', 'out', 'in/d/b', 'in/z', 'in/d/f']) {
      await put(key);
    }

    const pages = await listPages(bucket, { recursive: true, maxResults: 2 });
    expect(pages.map(p => p.objects.map(o => o.key))).toEqual([
      ['a', 'd/b'],
      ['d/e/c', 'd/f'],
      ['z'],
    ]);
    expect(pages.flatMap(p => p.prefixes)).toEqual([]);

    const below = await bucket.list({ prefix: 'd', recursive: true });
    expect(below.objects.map(o => o.key)).toEqual(['d/b', 'd/e/c', 'd/f']);
    expect(below.nextPageToken).toBeUndefined();
  });

  it('pages through one folder level, with a folder only once', async () => {
    const bucket = service().bucket('files');
    for (const key of ['a', 'd/1', 'd/2', 'e']) {
      await bucket.put(key, Buffer.from('x'), { contentType: 'text/plain' });
    }
    const pages = await listPages(bucket, { maxResults: 1 });
    expect(
      pages.map(p => [...p.objects.map(o => o.key), ...p.prefixes]),
    ).toEqual([['a'], ['d/'], ['e']]);
  });

  it('leaves out what cannot be read from a recursive list', async () => {
    const storage = new InMemoryStorage();
    const names = ['root/', 'root/d/', 'root/d/ok', 'root//ok', 'root/a//b'];
    for (const name of [...names, 'root/../x', 'root/a\\b']) {
      await storage
        .bucket('files')
        .file(name)
        .save(Buffer.from('x'), { resumable: false, contentType: 'a/b' });
    }
    const bucket = new GcsServiceImpl(
      [{ name: 'files', prefix: 'root/', http: 'none' }],
      () => storage,
    ).bucket('files');
    const { objects } = await bucket.list({ recursive: true });
    expect(objects.map(o => o.key)).toEqual(['d/ok']);
  });

  it('enforces content types and size limits', async () => {
    const bucket = service().bucket('small');
    await expect(
      bucket.put('k', Buffer.from('x'), { contentType: 'image/png' }),
    ).rejects.toThrow(/not allowed/);
    await expect(
      bucket.put('k', Buffer.from('123456'), { contentType: 'text/plain' }),
    ).rejects.toThrow(ObjectTooLargeError);
    await expect(
      bucket.put('k', Readable.from([Buffer.from('123'), Buffer.from('456')]), {
        contentType: 'text/plain',
      }),
    ).rejects.toThrow(ObjectTooLargeError);
    expect(await bucket.head('k')).toBeUndefined();

    const info = await bucket.put('k', Readable.from([Buffer.from('1234')]), {
      contentType: 'text/plain',
    });
    expect(info.size).toBe(4);
  });

  it('signs URLs that stay inside the prefix', async () => {
    const sub = service().bucket('files').withPrefix('sub');
    const url = new URL(
      await sub.signedReadUrl('/a b/ü?#.mp4', {
        expiresIn: 60,
        contentType: 'video/mp4',
        download: 'clip.mp4',
      }),
    );
    expect(url.host).toBe('gcs.invalid');
    expect(decodeURIComponent(url.pathname)).toBe(
      '/files/root/sub/a b/ü?#.mp4',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      'X-Goog-Expires': '60',
      'response-content-type': 'video/mp4',
      'response-content-disposition': expect.stringContaining('clip.mp4'),
    });
    for (const key of ['../k', 'a/../../k', '', 'a//k', 'a\\..\\k']) {
      await expect(sub.signedReadUrl(key, { expiresIn: 60 })).rejects.toThrow(
        /Invalid key/,
      );
    }
    await expect(sub.signedReadUrl('k', { expiresIn: 0 })).rejects.toThrow(
      /expiresIn/,
    );
  });
});

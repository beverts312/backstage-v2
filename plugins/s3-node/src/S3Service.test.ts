import { ConfigReader } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { Readable } from 'stream';
import { createInMemoryS3Service } from './createS3Service';
import { ObjectTooLargeError } from './errors';

const service = () =>
  createInMemoryS3Service({
    config: new ConfigReader({
      s3: {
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

describe('S3Service', () => {
  it('refuses buckets that are not configured', () => {
    expect(() => service().bucket('nope')).toThrow(NotFoundError);
    expect(service().listBuckets()).toEqual(['files', 'small']);
  });

  it('writes, describes, reads and deletes objects under the prefix', async () => {
    const bucket = service().bucket('files');
    const info = await bucket.put('a/b.txt', Buffer.from('hello'), {
      contentType: 'text/plain',
      cacheControl: 'max-age=5',
      metadata: { Owner: 'me' },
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
    await expect(bucket.read('gone')).rejects.toThrow(NotFoundError);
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
    expect(top.objects).toEqual([
      expect.objectContaining({ key: 'a.txt', size: 1 }),
    ]);
    expect(top.prefixes).toEqual(['d/']);
    const d = await bucket.list({ prefix: 'd' });
    expect(d.objects.map(o => o.key)).toEqual(['d/b.txt']);
    expect(d.prefixes).toEqual(['d/e/']);
  });

  it('pages a listing', async () => {
    const bucket = service().bucket('files');
    for (const key of ['a', 'b', 'c/d', 'e']) {
      await bucket.put(key, Buffer.from('x'), { contentType: 'text/plain' });
    }
    const first = await bucket.list({ maxResults: 2 });
    expect(first.objects.map(o => o.key)).toEqual(['a', 'b']);
    expect(first.nextPageToken).toBeDefined();
    const second = await bucket.list({
      maxResults: 2,
      pageToken: first.nextPageToken,
    });
    expect(second.prefixes).toEqual(['c/']);
    expect(second.objects.map(o => o.key)).toEqual(['e']);
    expect(second.nextPageToken).toBeUndefined();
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
});

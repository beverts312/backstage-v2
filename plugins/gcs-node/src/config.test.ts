import { ConfigReader } from '@backstage/config';
import { isAllowedContentType, readGcsConfig } from './config';

const read = (gcs?: unknown) =>
  readGcsConfig(new ConfigReader(gcs === undefined ? {} : { gcs }));

describe('readGcsConfig', () => {
  it('has safe defaults when nothing is configured', () => {
    expect(read()).toEqual({
      frameAncestors: ["'self'"],
      sandboxActiveContent: true,
      buckets: [],
    });
  });

  it('reads buckets and normalises them', () => {
    const config = read({
      projectId: 'p',
      frameAncestors: ['self', 'https://app.example.com'],
      sandboxActiveContent: false,
      buckets: [
        {
          name: 'my-bucket',
          prefix: '/sites',
          http: 'authenticated',
          maxBytes: 100,
          allowedContentTypes: ['Image/*'],
          indexDocument: 'index.html',
        },
        { name: 'other.bucket' },
      ],
    });
    expect(config.projectId).toBe('p');
    expect(config.frameAncestors).toEqual([
      "'self'",
      'https://app.example.com',
    ]);
    expect(config.sandboxActiveContent).toBe(false);
    expect(config.buckets).toEqual([
      {
        name: 'my-bucket',
        prefix: 'sites/',
        http: 'authenticated',
        maxBytes: 100,
        allowedContentTypes: ['image/*'],
        indexDocument: 'index.html',
      },
      { name: 'other.bucket', prefix: '', http: 'none' },
    ]);
  });

  it.each([
    [{ buckets: [{ name: 'A_B' }] }, /not a bucket name/],
    [{ buckets: [{ name: 'abc', http: 'open' }] }, /gcs.buckets\[0\].http/],
    [{ buckets: [{ name: 'abc', maxBytes: 0 }] }, /maxBytes/],
    [{ buckets: [{ name: 'abc', allowedContentTypes: ['png'] }] }, /MIME/],
    [{ buckets: [{ name: 'abc', prefix: 'a/../b' }] }, /prefix/],
    [
      { buckets: [{ name: 'abc', indexDocument: 'a/b.html' }] },
      /indexDocument/,
    ],
    [{ buckets: [{ name: 'abc' }, { name: 'abc' }] }, /listed twice/],
  ])('rejects %j', (gcs, message) => {
    expect(() => read(gcs)).toThrow(message);
  });
});

describe('isAllowedContentType', () => {
  it('matches exact types, wildcards and ignores parameters', () => {
    expect(isAllowedContentType(undefined, 'x/y')).toBe(true);
    expect(isAllowedContentType(['image/*'], 'image/png')).toBe(true);
    expect(
      isAllowedContentType(['text/html'], 'Text/HTML; charset=utf-8'),
    ).toBe(true);
    expect(isAllowedContentType(['image/*'], 'text/html')).toBe(false);
  });
});

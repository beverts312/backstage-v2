import { ConfigReader } from '@backstage/config';
import { isAllowedContentType, readS3Config } from './config';

const read = (s3?: unknown) =>
  readS3Config(new ConfigReader(s3 === undefined ? {} : { s3 }));

describe('readS3Config', () => {
  it('has safe defaults when nothing is configured', () => {
    expect(read()).toEqual({
      forcePathStyle: false,
      frameAncestors: ["'self'"],
      sandboxActiveContent: true,
      buckets: [],
    });
  });

  it('reads buckets and normalises them', () => {
    const config = read({
      region: 'us-east-1',
      endpoint: 'http://localhost:9000',
      forcePathStyle: true,
      frameAncestors: ['self', 'https://app.example.com'],
      sandboxActiveContent: false,
      buckets: [
        {
          name: 'my-bucket',
          region: 'eu-west-1',
          prefix: '/sites',
          http: 'authenticated',
          maxBytes: 100,
          allowedContentTypes: ['Image/*'],
          indexDocument: 'index.html',
        },
        { name: 'other.bucket' },
      ],
    });
    expect(config.region).toBe('us-east-1');
    expect(config.endpoint).toBe('http://localhost:9000');
    expect(config.forcePathStyle).toBe(true);
    expect(config.frameAncestors).toEqual([
      "'self'",
      'https://app.example.com',
    ]);
    expect(config.sandboxActiveContent).toBe(false);
    expect(config.buckets).toEqual([
      {
        name: 'my-bucket',
        region: 'eu-west-1',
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
    [{ buckets: [{ name: 'a'.repeat(64) }] }, /not a bucket name/],
    [{ buckets: [{ name: 'a..b' }] }, /not a bucket name/],
    [{ buckets: [{ name: 'abc', region: 'US East' }] }, /region/],
    [{ region: 'us_east' }, /s3.region/],
    [{ endpoint: 'ftp://x' }, /s3.endpoint/],
    [{ buckets: [{ name: 'abc', endpoint: 'x' }] }, /buckets\[0\].endpoint/],
    [{ endpoint: 'not a url' }, /s3.endpoint/],
    [{ buckets: [{ name: 'abc', http: 'open' }] }, /s3.buckets\[0\].http/],
    [{ buckets: [{ name: 'abc', maxBytes: 0 }] }, /maxBytes/],
    [{ buckets: [{ name: 'abc', allowedContentTypes: ['png'] }] }, /MIME/],
    [{ buckets: [{ name: 'abc', prefix: 'a/../b' }] }, /prefix/],
    [
      { buckets: [{ name: 'abc', indexDocument: 'a/b.html' }] },
      /indexDocument/,
    ],
    [{ buckets: [{ name: 'abc' }, { name: 'abc' }] }, /listed twice/],
  ])('rejects %j', (s3, message) => {
    expect(() => read(s3)).toThrow(message);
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

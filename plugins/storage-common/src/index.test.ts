import { getBucketLocation, isUsableFolder, isUsableKey } from './index';

const entity = (spec: object, kind = 'Resource') => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name: 'a' },
  spec: { type: 'bucket', ...spec },
});
const S3 = { vendor: 'aws', externalId: 'arn:aws:s3:::my.bucket-1' };

describe('getBucketLocation', () => {
  it('reads buckets on AWS and Google Cloud', () => {
    expect(
      getBucketLocation(entity({ ...S3, region: 'us-east-1', account: 'acc' })),
    ).toEqual({
      vendor: 'aws',
      bucket: 'my.bucket-1',
      region: 'us-east-1',
      accountRef: 'resource:default/acc',
    });
    expect(
      getBucketLocation(entity({ vendor: 'Google', externalId: 'my_bucket' })),
    ).toEqual({ vendor: 'google', bucket: 'my_bucket' });
  });

  it.each([
    ['another kind', entity(S3, 'Component')],
    ['another type', entity({ ...S3, type: 'queue' })],
    ['another vendor', entity({ vendor: 'cloudflare', externalId: 'abc' })],
    ['no vendor', entity({ externalId: 'abc' })],
    ['a vendor named after a property', entity({ vendor: 'constructor' })],
    ['no ID', entity({ vendor: 'aws' })],
    ['a plain name on AWS', entity({ vendor: 'aws', externalId: 'my-bucket' })],
    [
      'an object ARN',
      entity({ vendor: 'aws', externalId: 'arn:aws:s3:::my-bucket/*' }),
    ],
    ['a path', entity({ vendor: 'google', externalId: 'bucket/../other' })],
    ['an invalid spec', entity({ ...S3, versioning: 'yes' })],
  ])('has none for %s', (_, value) => {
    expect(getBucketLocation(value)).toBeUndefined();
  });
});

describe('keys', () => {
  it.each(['a', 'a/b c.txt', ' a', 'ü/…'])('can use %j', key => {
    expect(isUsableKey(key)).toBe(true);
  });

  it.each(['', '/a', 'a/', 'a//b', '../a', 'a/./b', 'a\\b', 'a\nb'])(
    'can not use %j',
    key => {
      expect(isUsableKey(key)).toBe(false);
    },
  );

  it('has a limit in bytes', () => {
    expect(isUsableKey('ü'.repeat(512))).toBe(true);
    expect(isUsableKey('ü'.repeat(513))).toBe(false);
  });

  it('can list the bucket and its folders', () => {
    expect(['', 'a/', 'a/b/'].every(isUsableFolder)).toBe(true);
    expect(['a', '/', 'a//', '../', ' a/'].some(isUsableFolder)).toBe(false);
  });
});

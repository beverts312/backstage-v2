import { ConfigReader } from '@backstage/config';
import { readGcsProviderConfigs } from './config';

const read = (gcs?: any) =>
  readGcsProviderConfigs(
    new ConfigReader(gcs ? { catalog: { providers: { gcs } } } : {}),
    ['files'],
  );

describe('readGcsProviderConfigs', () => {
  it('has no providers by default', () => {
    expect(read()).toEqual([]);
  });

  it('fills in the defaults', () => {
    expect(read({ main: { bucket: 'files' } })).toEqual([
      {
        id: 'main',
        bucket: 'files',
        pattern: '**/*.{yaml,yml}',
        allow: [
          { kind: 'Component' },
          { kind: 'System' },
          { kind: 'API' },
          { kind: 'Resource' },
        ],
        schedule: { frequency: { minutes: 10 }, timeout: { minutes: 3 } },
      },
    ]);
  });

  it('reads several providers for one bucket', () => {
    const configs = read({
      a: {
        bucket: 'files',
        pattern: '/a/*.yaml',
        allow: ['User', { kind: 'Resource', 'spec.type': 'database' }],
        schedule: { frequency: { hours: 1 }, timeout: { minutes: 5 } },
      },
      b: { bucket: 'files' },
    });
    expect(configs.map(c => c.id)).toEqual(['a', 'b']);
    expect(configs[0]).toMatchObject({
      pattern: 'a/*.yaml',
      allow: [{ kind: 'User' }, { kind: 'Resource', type: 'database' }],
      schedule: { frequency: { hours: 1 }, timeout: { minutes: 5 } },
    });
  });

  it.each([
    [{}, /'?catalog.providers.gcs.x.bucket/],
    [{ bucket: 'other' }, /x\.bucket: 'other' is not in gcs\.buckets/],
    [{ pattern: '../*.yaml' }, /x\.pattern/],
    [{ pattern: 'a//*.yaml' }, /x\.pattern/],
    [{ pattern: 'a\\*.yaml' }, /backslash/],
    [{ allow: [] }, /x\.allow: it must be a list/],
    [{ allow: 'Component' }, /x\.allow: it must be a list/],
    [{ allow: ['API', 'location'] }, /x\.allow\[1\]: Location/],
    [{ allow: [{ 'spec.type': 'a' }] }, /has no kind/],
    [{ allow: [{ kind: 'Resource', type: 'a' }] }, /'type' is not one of/],
    [{ allow: [{ kind: 'Resource', 'spec.type': '' }] }, /non-empty/],
    [{ schedule: { frequency: { hours: 1 } } }, /timeout/],
  ])('refuses %j', (provider, message) => {
    const isBucketTest = 'bucket' in provider || !Object.keys(provider).length;
    const x = isBucketTest ? provider : { bucket: 'files', ...provider };
    expect(() => read({ x })).toThrow(message);
  });
});

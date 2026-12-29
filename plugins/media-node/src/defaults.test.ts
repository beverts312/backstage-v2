import { ConfigReader } from '@backstage/config';
import { readMediaDefaults } from './defaults';

const read = (defaults?: object, locations = ['/a/']) =>
  readMediaDefaults(
    new ConfigReader({
      media: { buckets: { locations }, ...(defaults && { defaults }) },
    }),
  );

describe('readMediaDefaults', () => {
  it('uses the entity bucket for everything, unless there is another one', () => {
    const library = 'resource:default/library';
    expect(read({ entityBucket: 'Library' })).toEqual({
      entityBucket: library,
      thumbnailBucket: library,
      proxyBucket: library,
    });
    expect(
      read({ entityBucket: 'library', proxyBucket: 'resource:media/proxies' }),
    ).toEqual({
      entityBucket: library,
      thumbnailBucket: library,
      proxyBucket: 'resource:media/proxies',
    });
    expect(read().entityBucket).toBeUndefined();
  });

  it.each(['component:default/library', 'gs://library', 'a b'])(
    'refuses %j',
    entityBucket => {
      expect(() => read({ entityBucket })).toThrow(
        'Invalid config at media.defaults.entityBucket',
      );
    },
  );

  it('needs to know which buckets can be used', () => {
    expect(() => read({ entityBucket: 'library' }, [])).toThrow(
      'media.buckets.locations has to say',
    );
  });
});

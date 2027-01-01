import { Entity } from '@backstage/catalog-model';
import {
  getMediaAssetLocation,
  getMediaAssetSpec,
  getMediaCollectionSpec,
  isMediaAsset,
  isMediaCollection,
  isRestricted,
  pickPlayableFile,
} from './entity';
import { MediaFile } from './types';

const original = {
  role: 'original',
  store: 'archive',
  path: '2026/beach/original.mov',
  mimeType: 'video/quicktime',
};
const asset = (spec: object = {}, namespace?: string): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'beach', namespace },
  spec: { type: 'video', owner: 'studio', files: [original], ...spec },
});
const read = (entity: Entity) => {
  const result = getMediaAssetSpec(entity);
  return result?.success ? result.data : undefined;
};
const errorsOf = (spec: object) => {
  const result = getMediaAssetSpec(asset(spec));
  return result?.success === false ? result.errors : [];
};
const errorsOfFile = (file: object) =>
  errorsOf({ files: [{ ...original, ...file }] });

describe('isMediaAsset', () => {
  it('refuses other kinds, and the same kind from elsewhere', () => {
    expect(isMediaAsset(asset())).toBe(true);
    expect(isMediaAsset({ ...asset(), kind: 'Resource' })).toBe(false);
    expect(isMediaAsset({ ...asset(), apiVersion: 'example.com/v1' })).toBe(
      false,
    );
    expect(getMediaAssetSpec({ ...asset(), kind: 'Resource' })).toBeUndefined();
  });
});

describe('getMediaAssetSpec', () => {
  it('reads an asset with every field', () => {
    const spec = {
      type: 'video',
      owner: 'group:default/studio',
      system: 'system:default/summer-film',
      capturedAt: '2026-07-04',
      duration: 93.5,
      files: [
        { ...original, size: 8123456789, width: 3840, height: 2160 },
        {
          role: 'proxy',
          label: '720p',
          store: 'nas',
          path: 'beach/proxy.mp4',
          mimeType: 'video/mp4',
          codec: 'h264',
        },
        {
          role: 'captions',
          store: 'nas',
          path: 'beach/en.vtt',
          mimeType: 'text/vtt',
        },
      ],
      access: {
        readers: ['group:default/family'],
        editors: ['user:default/jane'],
        admins: ['user:default/alex'],
      },
    };
    expect(getMediaAssetSpec(asset(spec))).toEqual({
      success: true,
      data: spec,
    });
  });

  it.each(['audio', 'video', 'image'])('allows the type %s', type => {
    expect(read(asset({ type }))?.type).toBe(type);
  });

  it("writes refs in full and in lower case, in the asset's namespace", () => {
    const spec = read(
      asset(
        {
          owner: 'Studio',
          system: 'Film',
          access: { readers: ['User:Jane', 'group:Other/Family'] },
        },
        'Work',
      ),
    );
    expect(spec).toMatchObject({
      owner: 'group:work/studio',
      system: 'system:work/film',
      access: { readers: ['user:work/jane', 'group:other/family'] },
    });
  });

  it('gives the same result when read again', () => {
    const spec = read(
      asset({ system: 'film', access: { admins: ['user:a'] } }),
    );
    expect(read(asset(spec))).toEqual(spec);
  });

  it('takes a SHA-256 as 64 digits in lower case', () => {
    expect(errorsOfFile({ sha256: 'a1'.repeat(32) })).toEqual([]);
    for (const sha256 of ['', 'a1', 'A1'.repeat(32), 'g1'.repeat(32)]) {
      expect(errorsOfFile({ sha256 })).toEqual([
        'spec.files.0.sha256: Must be 64 digits of 0-9 and a-f',
      ]);
    }
  });

  it('names each field that is wrong', () => {
    expect(
      errorsOf({
        type: 'book',
        owner: undefined,
        files: [{ ...original, size: -1 }],
        colour: 'red',
      }),
    ).toEqual([
      expect.stringMatching(/^spec\.type: /),
      expect.stringMatching(/^spec\.owner: /),
      expect.stringMatching(/^spec\.files\.0\.size: /),
      expect.stringMatching(/^spec: .*colour/),
    ]);
    expect(errorsOf({ system: 'component:film' })).toEqual([
      'spec.system: Must be a system: component:film',
    ]);
  });

  it.each([undefined, []])('needs files, not %j', files => {
    expect(errorsOf({ files })).toEqual([
      expect.stringMatching(/^spec\.files: /),
    ]);
  });

  it.each([
    '2026-07-04',
    '2026-07-04T06:12:00Z',
    '2026-07-04T06:12:00.5-06:00',
  ])('allows the date %s', capturedAt => {
    expect(read(asset({ capturedAt }))?.capturedAt).toBe(capturedAt);
  });

  it.each(['2026-02-30', 'July 4', '2026-07-04T06:12:00', 2026])(
    'refuses the date %s',
    capturedAt => {
      expect(errorsOf({ capturedAt })).toEqual([
        expect.stringMatching(/^spec\.capturedAt: /),
      ]);
    },
  );

  describe('files', () => {
    it.each([
      '',
      '/beach.mov',
      'a//b.mov',
      'folder/',
      '../secret.mov',
      'a/../../secret.mov',
      './a.mov',
      'a\\..\\b.mov',
      'a\u0000.mov',
    ])('refuses the path %j', path => {
      expect(errorsOfFile({ path })).toEqual([
        expect.stringMatching(/^spec\.files\.0\.path: /),
      ]);
    });

    it('allows spaces, dots and other alphabets in a path', () => {
      const path = 'Été 2026/..beach v1.2/海.mov';
      expect(errorsOfFile({ path })).toEqual([]);
    });

    it.each([
      ['Resource:default/Raw_Footage', 'resource:default/raw_footage'],
      ['resource:raw.footage', 'resource:default/raw.footage'],
    ])('takes the bucket %s, with the ref in full', (store, full) => {
      const files = [{ ...original, store }];
      expect(read(asset({ files }))?.files[0].store).toBe(full);
    });

    it.each([
      '',
      'https://example.com',
      's3://bucket',
      'a/b',
      'component:default/raw',
      'resource:',
    ])('refuses the store %j', store => {
      expect(errorsOfFile({ store })).toEqual([
        expect.stringMatching(/^spec\.files\.0\.store: /),
      ]);
    });

    it('writes MIME types in lower case, and refuses parameters', () => {
      const files = [{ ...original, mimeType: 'Video/MP4' }];
      expect(read(asset({ files }))?.files[0].mimeType).toBe('video/mp4');
      for (const mimeType of ['mp4', 'video/*', 'video/mp4; codecs="x"']) {
        expect(errorsOfFile({ mimeType })).toEqual([
          expect.stringMatching(/^spec\.files\.0\.mimeType: /),
        ]);
      }
    });

    it('needs a label for the role other', () => {
      expect(errorsOfFile({ role: 'other' })).toEqual([
        'spec.files.0.label: Required for a file with the role other',
      ]);
      expect(errorsOfFile({ role: 'other', label: 'Project' })).toEqual([]);
    });

    it('needs an image for a thumbnail', () => {
      expect(errorsOfFile({ role: 'thumbnail' })).toEqual([
        'spec.files.0.mimeType: Must be an image for a thumbnail',
      ]);
    });

    it('allows a role more than once, but not a file', () => {
      const proxy = { ...original, role: 'proxy' };
      expect(
        errorsOf({ files: [proxy, { ...proxy, path: 'small.mov' }] }),
      ).toEqual([]);
      expect(errorsOf({ files: [original, proxy] })).toEqual([
        'spec.files.1.path: Duplicate: 2026/beach/original.mov',
      ]);
      expect(
        errorsOf({ files: [original, { ...original, store: 'nas' }] }),
      ).toEqual([]);
    });
  });

  // Whatever is wrong here must not turn a private asset into one for everyone.
  describe('access', () => {
    it.each(['readers', 'editors', 'admins'])(
      'refuses %s that are empty',
      list => {
        for (const value of [[], null, 'user:jane']) {
          expect(errorsOf({ access: { [list]: value } })).toEqual([
            expect.stringContaining(`spec.access.${list}: `),
          ]);
        }
      },
    );

    it.each([null, {}, []])('refuses %j', access => {
      expect(errorsOf({ access })).toEqual([
        expect.stringMatching(/^spec\.access: /),
      ]);
    });

    it('refuses a misspelled list', () => {
      expect(errorsOf({ access: { reader: ['user:jane'] } })).toContainEqual(
        expect.stringMatching(/^spec\.access: .*reader/),
      );
    });

    it.each(['jane', 'component:jane', 'user:a/b/c', ''])(
      'refuses %j, which is not a user or group',
      ref => {
        expect(errorsOf({ access: { readers: ['user:a', ref] } })).toEqual([
          expect.stringMatching(/^spec\.access\.readers\.1: /),
        ]);
      },
    );
  });
});

describe('metadata', () => {
  const parse = (metadata: unknown) =>
    getMediaAssetSpec({
      apiVersion: 'media.beverts312.io/v1alpha1',
      kind: 'MediaAsset',
      metadata: { name: 'a' },
      spec: {
        type: 'image',
        owner: 'studio',
        files: [
          { role: 'original', store: 'nas', path: 'a', mimeType: 'image/png' },
        ],
        metadata,
      } as any,
    });

  it('can have some of its fields', () => {
    const metadata = {
      camera: 'Google Pixel',
      resolution: '12 MP',
      location: { latitude: -33.9, longitude: 151.2 },
      timecode: '01:00:00:00',
      exposure: { shutterSpeed: 0.004, aperture: 1.8, flash: false },
      color: { bitDepth: 10, hdr: 'HLG' },
      tags: { artist: 'The Band', track: 3 },
      credits: { keywords: ['beach'] },
    };
    expect(parse(metadata)).toMatchObject({
      success: true,
      data: { metadata },
    });
  });

  it.each([
    [{}],
    [{ color: 'red' }],
    [{ orientation: 'tilted' }],
    [{ location: { latitude: 91, longitude: 0 } }],
    [{ location: { latitude: 1 } }],
    [{ exposure: {} }],
    [{ exposure: { iso: 0 } }],
    [{ color: { hdr: 'HDR' } }],
    [{ tags: { singer: 'x' } }],
    [{ credits: { keywords: [] } }],
  ])('refuses %j', metadata => {
    expect(parse(metadata)?.success).toBe(false);
  });
});

describe('location', () => {
  const fromFile = { latitude: 1.5, longitude: -2, altitude: 3 };
  const byHand = { latitude: 0, longitude: 0 };
  const locate = (spec: object) => {
    const result = getMediaAssetSpec(asset(spec));
    return result?.success ? getMediaAssetLocation(result.data) : result;
  };

  it('is the one that was set by hand, or else that of the file', () => {
    expect(locate({})).toBeUndefined();
    expect(locate({ metadata: { camera: 'x' } })).toBeUndefined();
    expect(locate({ metadata: { location: fromFile } })).toEqual({
      location: fromFile,
      isSetByHand: false,
    });
    expect(locate({ location: byHand })).toEqual({
      location: byHand,
      isSetByHand: true,
    });
    expect(
      locate({ location: byHand, metadata: { location: fromFile } }),
    ).toEqual({ location: byHand, isSetByHand: true });
  });

  it.each([
    [{ latitude: 91, longitude: 0 }, 'spec.location.latitude'],
    [{ latitude: 0, longitude: -181 }, 'spec.location.longitude'],
    [{ latitude: 1 }, 'spec.location.longitude'],
    [{ longitude: 1 }, 'spec.location.latitude'],
    [{ latitude: '1', longitude: 1 }, 'spec.location.latitude'],
    [{ ...fromFile }, 'spec.location'],
    [{}, 'spec.location'],
  ])('refuses %j', (location, field) => {
    expect(locate({ location })).toEqual({
      success: false,
      errors: expect.arrayContaining([expect.stringContaining(field)]),
    });
  });
});

describe('isRestricted', () => {
  it('is so only with readers', () => {
    const user = ['user:default/jane'];
    expect(isRestricted({})).toBe(false);
    expect(isRestricted({ access: { editors: user, admins: user } })).toBe(
      false,
    );
    expect(isRestricted({ access: { readers: user } })).toBe(true);
  });
});

describe('pickPlayableFile', () => {
  const file = (
    role: MediaFile['role'],
    mimeType: string,
    path = `${role}.x`,
  ): MediaFile => ({ role, mimeType, store: 'nas', path });
  const files = [
    file('original', 'video/quicktime'),
    file('thumbnail', 'image/jpeg'),
    file('mezzanine', 'video/mxf'),
    file('proxy', 'video/webm', 'a.webm'),
    file('proxy', 'video/mp4', 'b.mp4'),
  ];
  const pick = (...types: string[]) =>
    pickPlayableFile({ type: 'video', files }, f => types.includes(f.mimeType))
      ?.path;

  it('prefers a proxy, then a mezzanine, then the original', () => {
    expect(pick('video/webm', 'video/mp4', 'video/mxf')).toBe('a.webm');
    expect(pick('video/mp4', 'video/mxf')).toBe('b.mp4');
    expect(pick('video/quicktime', 'video/mxf')).toBe('mezzanine.x');
    expect(pick('video/quicktime')).toBe('original.x');
  });

  it('gives nothing if none can play', () => {
    expect(pick()).toBeUndefined();
    expect(pick('image/jpeg')).toBeUndefined();
  });

  it("only picks files of the asset's type", () => {
    expect(
      pickPlayableFile(
        {
          type: 'video',
          files: [file('proxy', 'image/jpeg'), file('original', 'video/mp4')],
        },
        () => true,
      )?.path,
    ).toBe('original.x');
  });
});

describe('getMediaCollectionSpec', () => {
  const collection = (spec: object): Entity => ({
    ...asset(),
    kind: 'MediaCollection',
    spec: spec as Entity['spec'],
  });

  it('writes refs in full, as for assets', () => {
    const entity = collection({
      owner: 'Studio',
      access: { readers: ['User:Jane'] },
    });
    expect(isMediaCollection(entity)).toBe(true);
    expect(getMediaCollectionSpec(entity)).toEqual({
      success: true,
      data: {
        owner: 'group:default/studio',
        access: { readers: ['user:default/jane'] },
      },
    });
  });

  it.each([
    ['no owner', {}, 'spec.owner: '],
    ['a misspelled field', { owner: 'x', acess: {} }, 'acess'],
    [
      'a misspelled list',
      { owner: 'x', access: { reader: ['user:jane'] } },
      'spec.access: ',
    ],
    [
      'an empty list',
      { owner: 'x', access: { readers: [] } },
      'spec.access.readers: Must not be empty',
    ],
    ['files', { owner: 'x', files: [] }, 'files'],
  ])('refuses %s, and names it', (_, spec, message) => {
    expect(getMediaCollectionSpec(collection(spec))).toEqual({
      success: false,
      errors: expect.arrayContaining([expect.stringContaining(message)]),
    });
  });

  it('is only about collections', () => {
    expect(getMediaCollectionSpec(asset())).toBeUndefined();
    expect(getMediaAssetSpec(collection({ owner: 'x' }))).toBeUndefined();
  });
});

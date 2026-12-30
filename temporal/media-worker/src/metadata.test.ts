import {
  describeSize,
  fromExif,
  fromProbe,
  nameCamera,
  parseIso6709,
  toCapturedAt,
} from './metadata';

describe('toCapturedAt', () => {
  it.each([
    ['2024:10:17 15:55:24', undefined, '2024-10-17'],
    ['2024:10:17 15:55:24', '-07:00', '2024-10-17T15:55:24-07:00'],
    ['2024:10:17 15:55:24.12', 'nonsense', '2024-10-17'],
    ['2024-10-17T15:55:24-0700', undefined, '2024-10-17T15:55:24-07:00'],
    ['2024-10-17T22:55:24.000000Z', undefined, '2024-10-17T22:55:24Z'],
    ['0000:00:00 00:00:00', undefined, undefined],
    ['1904-01-01T00:00:00.000000Z', undefined, undefined],
    ['2024:02:31 10:00:00', undefined, undefined],
    [undefined, undefined, undefined],
  ])('reads %s with zone %s as %s', (value, offset, expected) => {
    expect(toCapturedAt(value, offset)).toBe(expected);
  });
});

describe('parseIso6709', () => {
  it.each([
    [
      '+37.3349-122.0090+010.500/',
      { latitude: 37.3349, longitude: -122.009, altitude: 10.5 },
    ],
    ['-33.8568+151.2153/', { latitude: -33.8568, longitude: 151.2153 }],
    ['+00.0000+000.0000/', undefined],
    ['+3720.1-12200.5/', undefined],
    [undefined, undefined],
  ])('reads %s', (value, expected) => {
    expect(parseIso6709(value)).toEqual(expected);
  });
});

it('names cameras once', () => {
  expect(nameCamera('Canon', 'Canon EOS R5')).toBe('Canon EOS R5');
  expect(nameCamera('Google', 'Pixel')).toBe('Google Pixel');
  expect(nameCamera(undefined, undefined)).toBeUndefined();
});

it('names sizes', () => {
  expect(describeSize('video', 3840, 2160)).toEqual({
    ...{ orientation: 'landscape', resolution: '4k' },
  });
  expect(describeSize('video', 1080, 1920).resolution).toBe('1080p');
  expect(describeSize('image', 2076, 3420)).toEqual({
    ...{ orientation: 'portrait', resolution: '7 MP' },
  });
  expect(describeSize('image', 100, 100)).toEqual({
    ...{ orientation: 'square', resolution: 'Under 1 MP' },
  });
});

it('reads photos as they are shown', () => {
  expect(
    fromExif({
      ...{ FileType: 'JPEG', ImageWidth: 4000, ImageHeight: 3000 },
      ...{ Orientation: 6, Make: 'Google', Model: 'Pixel' },
      ...{ GPSLatitude: -1.23456789, GPSLongitude: 2, GPSAltitude: 3.14 },
    }),
  ).toMatchObject({
    file: { width: 3000, height: 4000, codec: 'jpeg' },
    metadata: {
      ...{ camera: 'Google Pixel', orientation: 'portrait' },
      location: { latitude: -1.234568, longitude: 2, altitude: 3.1 },
    },
  });
});

describe('exposure and credits of photos', () => {
  it('reads them', () => {
    expect(
      fromExif({
        ...{ ExposureTime: 0.0333333333, FNumber: 1.8, ISO: 200, Flash: 25 },
        ...{ FocalLength: 6.81, FocalLengthIn35mmFormat: 24 },
        ...{ Artist: 1984, 'By-line': 'Someone else', Rights: '© Jane' },
        ...{ ImageDescription: ' ', Description: 'At\nthe\u0000 beach ' },
        ...{ Keywords: ['beach', 2024], Subject: 'beach', Software: 17.1 },
      }).metadata,
    ).toMatchObject({
      exposure: {
        ...{ shutterSpeed: 0.03333, aperture: 1.8, iso: 200, flash: true },
        ...{ focalLength: 6.81, focalLength35mm: 24 },
      },
      credits: {
        ...{ creator: '1984', copyright: '© Jane' },
        ...{ description: 'At the beach', software: '17.1' },
        keywords: ['beach', '2024'],
      },
    });
  });

  it('knows a flash that did not fire from one that is not known', () => {
    expect(fromExif({ Flash: 16 }).metadata.exposure).toEqual({ flash: false });
    expect(fromExif({ FNumber: 2 }).metadata.exposure?.flash).toBeUndefined();
  });

  it('leaves out groups without anything, and limits long ones', () => {
    const empty = fromExif({ ExposureTime: 0, Artist: '', Keywords: [] });
    expect(empty.metadata.exposure).toBeUndefined();
    expect(empty.metadata.credits).toBeUndefined();
    const { credits } = fromExif({
      Description: 'x'.repeat(5000),
      Keywords: Array.from({ length: 80 }, (_, i) => `k${i}`),
    }).metadata;
    expect(credits?.description).toHaveLength(2000);
    expect(credits?.keywords).toHaveLength(50);
  });
});

describe('color and timecode of videos', () => {
  const colorOf = (stream: object) =>
    fromProbe('video', { streams: [{ codec_type: 'video', ...stream }] })
      ?.metadata.color;
  const DOVI = { side_data_type: 'DOVI configuration record' };

  it.each([
    [{ color_transfer: 'smpte2084' }, 'HDR10'],
    [{ color_transfer: 'arib-std-b67' }, 'HLG'],
    [
      { color_transfer: 'arib-std-b67', side_data_list: [DOVI] },
      'Dolby Vision',
    ],
    [{ color_transfer: 'bt709' }, undefined],
  ])('reads the range of %j', (stream, hdr) => {
    expect(colorOf({ pix_fmt: 'yuv420p', ...stream })?.hdr).toBe(hdr);
  });

  it.each([
    [{ bits_per_raw_sample: '10', pix_fmt: 'yuv420p10le' }, 10],
    [{ pix_fmt: 'yuv422p10le' }, 10],
    [{ pix_fmt: 'p010le' }, 10],
    [{ pix_fmt: 'yuv420p' }, 8],
    [{ pix_fmt: 'yuvj420p' }, 8],
    [{ pix_fmt: 'odd' }, undefined],
  ])('reads the bit depth of %j', (stream, bitDepth) => {
    expect(colorOf(stream)?.bitDepth).toBe(bitDepth);
  });

  it('leaves out what is not known', () => {
    expect(colorOf({ profile: 'unknown' })).toBeUndefined();
  });

  it('finds a timecode in a stream of its own', () => {
    expect(
      fromProbe('video', {
        streams: [
          { codec_type: 'video' },
          { codec_type: 'data', tags: { timecode: '01:00:00:00' } },
        ],
      })?.metadata.timecode,
    ).toBe('01:00:00:00');
  });
});

it('reads tags of audio, however they are written', () => {
  expect(
    fromProbe('audio', {
      format: {
        tags: {
          ...{ TITLE: 'Song', ARTIST: 'The Band', Album: 'First' },
          ...{ track: '3/12', DATE: '2019-05-01', genre: 'Rock' },
          ...{ COPYRIGHT: '2019 The Band', encoder: 'Lavf61.7.100' },
        },
      },
      streams: [{ codec_type: 'audio', codec_name: 'flac', profile: 'x' }],
    })?.metadata,
  ).toEqual({
    tags: {
      ...{ title: 'Song', artist: 'The Band', album: 'First' },
      ...{ track: 3, genre: 'Rock', year: 2019 },
    },
    credits: { copyright: '2019 The Band', software: 'Lavf61.7.100' },
  });
});

it('reads what ffprobe says of a phone video', () => {
  expect(
    fromProbe('video', {
      format: {
        ...{ duration: '12.345678', bit_rate: '24000000' },
        tags: {
          creation_time: '2024-10-17T22:55:24.000000Z',
          'com.apple.quicktime.creationdate': '2024-10-17T15:55:24-0700',
          'com.apple.quicktime.make': 'Apple',
          'com.apple.quicktime.model': 'iPhone 15',
          'com.apple.quicktime.software': '17.6.1',
          'com.apple.quicktime.location.ISO6709': '+37.3349-122.0090+010.5/',
        },
      },
      streams: [
        {
          ...{ codec_type: 'video', codec_name: 'hevc' },
          ...{ width: 1920, height: 1080, avg_frame_rate: '30000/1001' },
          ...{ profile: 'Main', pix_fmt: 'yuv420p', color_space: 'bt709' },
          side_data_list: [{ rotation: -90 }],
        },
        {
          ...{ codec_type: 'audio', codec_name: 'aac' },
          ...{ channels: 2, sample_rate: '44100' },
        },
      ],
    }),
  ).toEqual({
    file: { width: 1080, height: 1920, codec: 'hevc' },
    duration: 12.346,
    capturedAt: '2024-10-17T15:55:24-07:00',
    metadata: {
      ...{ camera: 'Apple iPhone 15', frameRate: 29.97, bitrate: 24_000_000 },
      ...{ audioCodec: 'aac', audioChannels: 2, sampleRate: 44_100 },
      ...{ orientation: 'portrait', resolution: '1080p' },
      color: {
        ...{ profile: 'Main', pixelFormat: 'yuv420p', bitDepth: 8 },
        space: 'bt709',
      },
      credits: { software: '17.6.1' },
      location: { latitude: 37.3349, longitude: -122.009, altitude: 10.5 },
    },
  });
  const cover = { codec_type: 'video', disposition: { attached_pic: 1 } };
  expect(fromProbe('video', { streams: [cover] })).toBeUndefined();
});

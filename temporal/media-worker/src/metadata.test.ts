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
          'com.apple.quicktime.location.ISO6709': '+37.3349-122.0090+010.5/',
        },
      },
      streams: [
        {
          ...{ codec_type: 'video', codec_name: 'hevc' },
          ...{ width: 1920, height: 1080, avg_frame_rate: '30000/1001' },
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
      location: { latitude: 37.3349, longitude: -122.009, altitude: 10.5 },
    },
  });
  const cover = { codec_type: 'video', disposition: { attached_pic: 1 } };
  expect(fromProbe('video', { streams: [cover] })).toBeUndefined();
});

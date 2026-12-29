import type {
  MediaAssetMetadata,
  MediaAssetType,
  MediaFile,
  MediaLocation,
} from '@beverts312/backstage-plugin-media-common';

/** What a file says about itself. */
export interface Extracted {
  file: Pick<MediaFile, 'width' | 'height' | 'codec'>;
  duration?: number;
  capturedAt?: string;
  metadata: MediaAssetMetadata;
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** Such as `Canon EOS R5` and not `Canon Canon EOS R5`. */
export function nameCamera(make: unknown, model: unknown): string | undefined {
  const [a, b] = [make, model].map(value => String(value ?? '').trim());
  return (
    (b.toLowerCase().startsWith(a.toLowerCase()) ? b : `${a} ${b}`.trim()) ||
    undefined
  );
}

/** Undefined for 0, 0, which is what cameras without a position write. */
export function toLocation(
  latitude: unknown,
  longitude: unknown,
  altitude?: unknown,
): MediaLocation | undefined {
  const [lat, lon] = [latitude, longitude].map(value =>
    typeof value === 'number' ? value : NaN,
  );
  if (
    !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) ||
    (lat === 0 && lon === 0)
  ) {
    return undefined;
  }
  return {
    // About 10 cm.
    latitude: round(lat, 6),
    longitude: round(lon, 6),
    ...(typeof altitude === 'number' &&
      Number.isFinite(altitude) && { altitude: round(altitude, 1) }),
  };
}

/** From degrees with a fraction, such as `+37.3349-122.0090+010.5/`. */
export function parseIso6709(value: unknown): MediaLocation | undefined {
  const match =
    /^([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?(?:CRS.*)?\/?$/.exec(
      String(value ?? ''),
    );
  return match
    ? toLocation(
        Number(match[1]),
        Number(match[2]),
        match[3] === undefined ? undefined : Number(match[3]),
      )
    : undefined;
}

/**
 * A time of a photo or video, such as `2026:07:04 06:12:00`. Without a time zone, only the
 * date is certain, so that is all it gives.
 */
export function toCapturedAt(
  value: unknown,
  offset?: unknown,
): string | undefined {
  const match =
    /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d:\d\d:\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$/.exec(
      String(value ?? '').trim(),
    );
  if (!match) {
    return undefined;
  }
  const [, year, month, day, time, ownZone] = match;
  const date = `${year}-${month}-${day}`;
  const parsed = new Date(`${date}T${time}Z`);
  // Those before are what a clock says that was never set.
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date ||
    Number(year) <= 1970
  ) {
    return undefined;
  }
  const zone = /^(Z|[+-]\d\d:?\d\d)$/.exec(
    String(ownZone ?? offset ?? '').trim(),
  )?.[1];
  return zone
    ? `${date}T${time}${zone.replace(/^(.\d\d)(\d\d)$/, '$1:$2')}`
    : date;
}

const VIDEO_SIZES: Array<[number, string]> = [
  [7680, '8k'],
  [3840, '4k'],
  [2560, '1440p'],
  [1920, '1080p'],
  [1280, '720p'],
  [0, 'SD'],
];

/** What can be told from the size. */
export function describeSize(
  type: MediaAssetType,
  width?: number,
  height?: number,
): Pick<MediaAssetMetadata, 'orientation' | 'resolution'> {
  if (!width || !height) {
    return {};
  }
  const orientation = width > height ? 'landscape' : 'portrait';
  const megapixels = Math.round((width * height) / 1e6);
  const long = Math.max(width, height);
  return {
    orientation: width === height ? 'square' : orientation,
    resolution:
      type === 'image'
        ? `${megapixels || 'Under 1'} MP`
        : VIDEO_SIZES.find(([min]) => long >= min)![1],
  };
}

/** From what `exiftool -j -n` says of an image. */
export function fromExif(tags: Record<string, any>): Extracted {
  const turned = Number(tags.Orientation) >= 5;
  const [w, h] = [tags.ImageWidth, tags.ImageHeight].map(
    value => Number(value) || undefined,
  );
  const [width, height] = turned ? [h, w] : [w, h];
  const lens = String(tags.LensModel ?? '').trim();
  return {
    file: { width, height, codec: tags.FileType?.toLowerCase() },
    capturedAt:
      toCapturedAt(tags.DateTimeOriginal, tags.OffsetTimeOriginal) ??
      toCapturedAt(tags.CreateDate, tags.OffsetTimeDigitized),
    metadata: {
      camera: nameCamera(tags.Make, tags.Model),
      lens: lens || undefined,
      ...describeSize('image', width, height),
      location: toLocation(
        tags.GPSLatitude,
        tags.GPSLongitude,
        tags.GPSAltitude,
      ),
    },
  };
}

/** Whether ffprobe says that it is to be turned to the side. */
const isTurned = (stream: any) =>
  (stream.side_data_list ?? []).some(
    (data: any) => Math.abs(data.rotation ?? 0) % 180 === 90,
  );

/** From what ffprobe says of audio or video. Undefined if it has nothing of its type. */
export function fromProbe(
  type: 'audio' | 'video',
  probed: any,
): Extracted | undefined {
  const streams: any[] = probed.streams ?? [];
  const audio = streams.find(s => s.codec_type === 'audio');
  const video = streams.find(
    s => s.codec_type === 'video' && !s.disposition?.attached_pic,
  );
  const main = type === 'audio' ? audio : video;
  if (!main) {
    return undefined;
  }
  const { format = {} } = probed;
  const tags: Record<string, unknown> = { ...main.tags, ...format.tags };
  const apple = (name: string) => tags[`com.apple.quicktime.${name}`];
  const positive = (value: unknown) =>
    Number(value) > 0 && Number.isFinite(Number(value))
      ? Number(value)
      : undefined;

  const [w, h] =
    type === 'video' ? [positive(main.width), positive(main.height)] : [];
  const [width, height] = isTurned(main) ? [h, w] : [w, h];
  const [frames, seconds] = String(
    (type === 'video' && main.avg_frame_rate) || '',
  )
    .split('/')
    .map(Number);
  const frameRate = positive(frames / (seconds ?? 1));
  const duration = positive(format.duration ?? main.duration);
  const bitrate = positive(format.bit_rate);
  return {
    file: { width, height, codec: main.codec_name },
    duration: duration && Math.max(round(duration, 3), 0.001),
    capturedAt:
      toCapturedAt(apple('creationdate')) ?? toCapturedAt(tags.creation_time),
    metadata: {
      camera: nameCamera(
        apple('make') ?? tags['com.android.manufacturer'],
        apple('model') ?? tags['com.android.model'],
      ),
      frameRate: frameRate && round(frameRate, 3),
      bitrate: bitrate && Math.round(bitrate),
      ...(type === 'video' && audio && { audioCodec: audio.codec_name }),
      audioChannels: positive(audio?.channels),
      sampleRate: positive(audio?.sample_rate),
      ...describeSize(type, width, height),
      location: parseIso6709(apple('location.ISO6709') ?? tags.location),
    },
  };
}

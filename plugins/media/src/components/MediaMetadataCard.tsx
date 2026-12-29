import { useEntity } from '@backstage/plugin-catalog-react';
import { Link, Text } from '@backstage/ui';
import {
  getMediaAssetSpec,
  MediaLocation,
} from '@beverts312/backstage-plugin-media-common';
import { formatBitrate, formatChannels, formatLocation } from '../format';
import { Field, Fields, TitledCard } from './Fields';

const toMapUrl = ({ latitude, longitude }: MediaLocation) =>
  `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`;

/**
 * Entity page card with what the original of a media asset says about itself. It shows
 * nothing until the workflow "Extract metadata" has run.
 *
 * @public
 */
export function MediaMetadataCard() {
  const { entity } = useEntity();
  const spec = getMediaAssetSpec(entity);
  if (!spec?.success || !spec.data.metadata) {
    return null;
  }
  const { files, metadata } = spec.data;
  const { camera, lens, frameRate, bitrate, location } = metadata;
  const { audioCodec, audioChannels, sampleRate } = metadata;
  const { orientation, resolution } = metadata;
  const original = files.find(({ role }) => role === 'original');
  const { width, height, codec } = original ?? {};
  const rows: Array<[string, string | undefined | 0]> = [
    ['Camera', camera],
    ['Lens', lens],
    [
      'Dimensions',
      width &&
        height &&
        `${width}×${height}${resolution ? ` (${resolution})` : ''}`,
    ],
    ['Orientation', orientation],
    ['Codec', codec],
    ['Frame rate', frameRate && `${frameRate} fps`],
    ['Bitrate', bitrate && formatBitrate(bitrate)],
    [
      'Audio',
      [
        audioCodec,
        audioChannels && formatChannels(audioChannels),
        sampleRate && `${sampleRate / 1000} kHz`,
      ]
        .filter(Boolean)
        .join(' · '),
    ],
  ];
  return (
    <TitledCard title="Metadata">
      <Fields>
        {rows.map(
          ([label, value]) =>
            value && (
              <Field key={label} label={label}>
                <Text>{value}</Text>
              </Field>
            ),
        )}
        {location && (
          <Field label="Location">
            <Link
              href={toMapUrl(location)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {formatLocation(location)}
            </Link>
          </Field>
        )}
      </Fields>
    </TitledCard>
  );
}

import { useEntity } from '@backstage/plugin-catalog-react';
import { Link, Text } from '@backstage/ui';
import {
  getMediaAssetLocation,
  getMediaAssetSpec,
  MediaLocation,
} from '@beverts312/backstage-plugin-media-common';
import {
  formatBitrate,
  formatChannels,
  formatFocalLength,
  formatLocation,
  formatShutter,
} from '../format';
import { Field, Fields, TitledCard } from './Fields';

const toMapUrl = ({ latitude, longitude }: MediaLocation) =>
  `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`;

type Row = [label: string, value: string | undefined | 0];

/** Only the rows that have a value. */
function Rows({ rows }: { rows: Row[] }) {
  return (
    <>
      {rows.map(
        ([label, value]) =>
          value && (
            <Field key={label} label={label}>
              <Text>{value}</Text>
            </Field>
          ),
      )}
    </>
  );
}

/** Rows below a heading, or nothing if none has a value. */
function Section({ title, rows }: { title: string; rows: Row[] }) {
  return rows.some(([, value]) => value) ? (
    <section aria-label={title}>
      <Text
        as="h4"
        weight="bold"
        style={{ margin: 'var(--bui-space-4) 0 var(--bui-space-2)' }}
      >
        {title}
      </Text>
      <Fields>
        <Rows rows={rows} />
      </Fields>
    </section>
  ) : null;
}

/**
 * Entity page card with what the original of a media asset says about itself. It shows
 * nothing until the workflow "Extract metadata" has run, or someone has set a location.
 *
 * @public
 */
export function MediaMetadataCard() {
  const { entity } = useEntity();
  const spec = getMediaAssetSpec(entity);
  if (!spec?.success) {
    return null;
  }
  const place = getMediaAssetLocation(spec.data);
  if (!spec.data.metadata && !place) {
    return null;
  }
  const { files, metadata = {} } = spec.data;
  const { camera, lens, frameRate, bitrate } = metadata;
  const { audioCodec, audioChannels, sampleRate } = metadata;
  const { orientation, resolution, timecode } = metadata;
  const { exposure = {}, color = {}, tags = {}, credits = {} } = metadata;
  const original = files.find(({ role }) => role === 'original');
  const { width, height, codec } = original ?? {};
  const rows: Row[] = [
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
    ['Timecode', timecode],
  ];
  return (
    <TitledCard title="Metadata">
      <Fields>
        <Rows rows={rows} />
        {place && (
          <Field label="Location">
            <Link
              href={toMapUrl(place.location)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {formatLocation(place.location)}
            </Link>
            {place.isSetByHand && (
              <>
                {' '}
                <Text
                  variant="body-small"
                  color="secondary"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  Set by hand
                </Text>
              </>
            )}
          </Field>
        )}
      </Fields>
      <Section
        title="Exposure"
        rows={[
          [
            'Shutter',
            exposure.shutterSpeed && formatShutter(exposure.shutterSpeed),
          ],
          ['Aperture', exposure.aperture && `f/${exposure.aperture}`],
          ['ISO', exposure.iso && String(exposure.iso)],
          [
            'Focal length',
            formatFocalLength(exposure.focalLength, exposure.focalLength35mm),
          ],
          [
            'Flash',
            { true: 'Fired', false: 'Did not fire' }[String(exposure.flash)],
          ],
        ]}
      />
      <Section
        title="Color"
        rows={[
          ['HDR', color.hdr],
          ['Bit depth', color.bitDepth && `${color.bitDepth} bit`],
          ['Color space', color.space],
          ['Pixel format', color.pixelFormat],
          ['Codec profile', color.profile],
        ]}
      />
      <Section
        title="Tags"
        rows={[
          ['Title', tags.title],
          ['Artist', tags.artist],
          ['Album', tags.album],
          ['Track', tags.track && String(tags.track)],
          ['Genre', tags.genre],
          ['Year', tags.year && String(tags.year)],
        ]}
      />
      <Section
        title="Credits"
        rows={[
          ['Creator', credits.creator],
          ['Copyright', credits.copyright],
          ['Description', credits.description],
          ['Keywords', credits.keywords?.join(', ')],
          ['Software', credits.software],
        ]}
      />
    </TitledCard>
  );
}

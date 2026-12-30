import { Entity } from '@backstage/catalog-model';
import { useEntityRefLink } from '@backstage/plugin-catalog-react';
import { Card, CardBody, Flex, Text } from '@backstage/ui';
import {
  MediaAssetSpec,
  getMediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import {
  RiFileUnknowLine,
  RiFilmLine,
  RiImageLine,
  RiMusic2Line,
} from '@remixicon/react';
import { CSSProperties, useState } from 'react';
import { formatDuration } from '../format';
import { findThumbnail } from '../playable';
import { useFileUrls } from './useMedia';

const TYPES = {
  audio: { name: 'Audio', Icon: RiMusic2Line },
  image: { name: 'Image', Icon: RiImageLine },
  video: { name: 'Video', Icon: RiFilmLine },
};

const pictureStyle: CSSProperties = {
  // Keeps its size while the picture loads, so that nothing jumps.
  aspectRatio: '16 / 9',
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
  background: 'var(--bui-bg-neutral-2)',
  color: 'var(--bui-fg-secondary)',
};

const readSpec = (entity: Entity) => {
  const parsed = getMediaAssetSpec(entity);
  return parsed?.success ? parsed.data : undefined;
};

/** The thumbnail of a media asset, or else an icon for its type. */
export function AssetPicture(props: {
  entity: Entity;
  /** Whether the browser has the cookie to load files with. */
  canLoad: boolean;
  iconSize?: number;
}) {
  const { entity, canLoad, iconSize = 48 } = props;
  const spec = readSpec(entity);
  const Icon = spec ? TYPES[spec.type].Icon : RiFileUnknowLine;
  const icon = <Icon size={iconSize} aria-hidden />;
  return (
    <div style={pictureStyle}>
      {spec && canLoad ? (
        <Thumbnail entity={entity} spec={spec} fallback={icon} />
      ) : (
        icon
      )}
    </div>
  );
}

/** A card that links to the page of a media asset, with its picture. */
export function MediaAssetCard(props: {
  entity: Entity;
  /** Whether the browser has the cookie to load files with. */
  canLoad: boolean;
}) {
  const { entity, canLoad } = props;
  const link = useEntityRefLink();
  const { name, title = name } = entity.metadata;
  const spec = readSpec(entity);
  return (
    <Card href={link(entity)} label={title} style={{ height: '100%' }}>
      <AssetPicture entity={entity} canLoad={canLoad} />
      <CardBody>
        <Flex direction="column" gap="0.5">
          <Text weight="bold" style={{ overflowWrap: 'anywhere' }}>
            {title}
          </Text>
          <Text variant="body-small" color="secondary">
            {[
              spec ? TYPES[spec.type].name : 'Unknown type',
              spec?.duration !== undefined && formatDuration(spec.duration),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </Flex>
      </CardBody>
    </Card>
  );
}

function Thumbnail(props: {
  entity: Entity;
  spec: MediaAssetSpec;
  fallback: JSX.Element;
}) {
  const { entity, spec, fallback } = props;
  const urls = useFileUrls(entity, spec.files.length);
  const index = findThumbnail(spec);
  const url = index === undefined ? undefined : urls?.[index].url;
  const [broken, setBroken] = useState<string>();
  if (!url || broken === url) {
    return fallback;
  }
  return (
    <img
      src={url}
      // The title is beside it.
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setBroken(url)}
      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
    />
  );
}

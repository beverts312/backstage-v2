import { CopyTextButton } from '@backstage/core-components';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Flex, Link, Text } from '@backstage/ui';
import { getMediaAssetSpec } from '@beverts312/backstage-plugin-media-common';
import {
  useFileUrls,
  useMediaCookie,
} from '@beverts312/backstage-plugin-media-react';
import { describeFile, nameFile } from '../format';
import { Duplicates } from './Duplicates';
import { TitledCard } from './Fields';
import { StoreName, useStoreRefs } from './StoreName';

/**
 * Entity page card with every file of a media asset, to download, with links to where they
 * are stored and to other assets with the same original.
 *
 * @public
 */
export function MediaFilesCard() {
  const { entity } = useEntity();
  const spec = getMediaAssetSpec(entity);
  const files = spec?.success ? spec.data.files : [];
  const urls = useFileUrls(entity, files.length);
  const cookie = useMediaCookie();
  const storeRefs = useStoreRefs(files.map(({ store }) => store));
  const checksum = files.find(({ role }) => role === 'original')?.sha256;
  if (!files.length) {
    return null;
  }
  return (
    <TitledCard title="Files">
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {files.map((file, index) => (
          <li
            key={index}
            style={{
              padding: 'var(--bui-space-3) 0',
              borderTop: index ? '1px solid var(--bui-border-1)' : undefined,
            }}
          >
            <Flex justify="between" align="center" gap="4">
              <Flex direction="column" gap="0.5" style={{ minWidth: 0 }}>
                <Text weight="bold">{nameFile(file)}</Text>
                <Text
                  variant="body-small"
                  color="secondary"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {describeFile(file)}
                </Text>
                <Text
                  variant="body-small"
                  color="secondary"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  <StoreName
                    store={file.store}
                    entityRef={storeRefs.get(file.store)}
                  />
                  : {file.path}
                </Text>
                {file.sha256 && (
                  <Flex align="center" gap="1">
                    <Text
                      variant="body-small"
                      color="secondary"
                      title={file.sha256}
                    >
                      SHA-256: {file.sha256.slice(0, 12)}…
                    </Text>
                    <CopyTextButton
                      text={file.sha256}
                      tooltipText="Copied"
                      aria-label={`Copy the SHA-256 of ${nameFile(file)}`}
                      variant="tertiary"
                    />
                  </Flex>
                )}
              </Flex>
              {urls && cookie.status === 'ready' && (
                <Link
                  href={urls[index].downloadUrl}
                  target="_blank"
                  aria-label={`Download ${nameFile(file)}`}
                >
                  Download
                </Link>
              )}
            </Flex>
          </li>
        ))}
      </ul>
      {checksum && <Duplicates entity={entity} sha256={checksum} />}
    </TitledCard>
  );
}

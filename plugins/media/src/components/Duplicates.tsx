import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLinks } from '@backstage/plugin-catalog-react';
import { Flex, Text } from '@backstage/ui';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import useAsync from 'react-use/esm/useAsync';

const LIMIT = 10;

/**
 * Links to other assets that have a file with the same content. The catalog leaves out
 * those that the user may not view, so this doesn't say that there are any.
 */
export function Duplicates(props: { entity: Entity; sha256: string }) {
  const { entity, sha256 } = props;
  const catalogApi = useApi(catalogApiRef);
  const ownRef = stringifyEntityRef(entity);
  // Without an answer it shows nothing, as the files are of use without this.
  const { value } = useAsync(
    () =>
      catalogApi.queryEntities({
        // One more, as the asset itself is one of them.
        limit: LIMIT + 1,
        filter: { kind: MEDIA_ASSET_KIND, 'spec.files.sha256': sha256 },
        fields: ['kind', 'metadata.namespace', 'metadata.name'],
        orderFields: [{ field: 'metadata.name', order: 'asc' }],
      }),
    [catalogApi, sha256],
  );
  const others = (value?.items ?? [])
    .map(item => stringifyEntityRef(item))
    .filter(ref => ref !== ownRef)
    .slice(0, LIMIT);
  if (!value || !others.length) {
    return null;
  }
  const rest = value.totalItems - 1 - others.length;
  return (
    <Flex
      direction="column"
      gap="0.5"
      style={{
        paddingTop: 'var(--bui-space-3)',
        borderTop: '1px solid var(--bui-border-1)',
      }}
    >
      <Text weight="bold">Same file as</Text>
      <div>
        <EntityRefLinks entityRefs={others} />
        {rest > 0 && ` and ${rest} more`}
      </div>
    </Flex>
  );
}

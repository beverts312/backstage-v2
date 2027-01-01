import { EntityRefLinks, useEntity } from '@backstage/plugin-catalog-react';
import { Text } from '@backstage/ui';
import { getMediaAssetSpec } from '@beverts312/backstage-plugin-media-common';
import { formatDuration } from '@beverts312/backstage-plugin-media-react';
import { formatCapturedAt } from '../format';
import { EditAssetButton } from './EditAsset';
import { Field, Fields, TitledCard } from './Fields';

/**
 * Entity page card with when a media asset was made, how long it is, and who may do
 * what with it. The catalog's own card has its owner, system and tags.
 *
 * @public
 */
export function MediaDetailsCard() {
  const { entity } = useEntity();
  const spec = getMediaAssetSpec(entity);
  if (!spec?.success) {
    return null;
  }
  const { access = {}, capturedAt, duration, owner, relatedTo } = spec.data;
  const { readers, editors, admins = [] } = access;
  return (
    <TitledCard title="Details" action={<EditAssetButton />}>
      <Fields>
        {capturedAt && (
          <Field label="Captured">
            <Text>{formatCapturedAt(capturedAt)}</Text>
          </Field>
        )}
        {duration !== undefined && (
          <Field label="Duration">
            <Text>{formatDuration(duration)}</Text>
          </Field>
        )}
        {relatedTo && relatedTo.length > 0 && (
          <Field label="Related to">
            <EntityRefLinks entityRefs={relatedTo} />
          </Field>
        )}
        <Field label="Can view">
          {readers ? (
            <EntityRefLinks entityRefs={readers} />
          ) : (
            <Text>Everyone who is signed in</Text>
          )}
        </Field>
        {editors && (
          <Field label="Can edit">
            <EntityRefLinks entityRefs={editors} />
          </Field>
        )}
        <Field label="Can manage">
          <EntityRefLinks entityRefs={[...new Set([owner, ...admins])]} />
        </Field>
      </Fields>
    </TitledCard>
  );
}

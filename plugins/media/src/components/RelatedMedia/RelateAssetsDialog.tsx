import { Entity } from '@backstage/catalog-model';
import { Flex, Text } from '@backstage/ui';
import { useState } from 'react';
import { RelatedPicker } from '../EditAsset/RelatedPicker';
import { LinkDialog, countAssets } from './LinkDialog';
import { useLinkAssets } from './useLinkAssets';

/** Relates many assets to the same entities. */
export function RelateAssetsDialog(props: {
  /** Has to stay the same while this is open. */
  assets: Entity[];
  /** Gets those that are saved. */
  onLinked: (assets: Entity[]) => void;
  onClose: () => void;
}) {
  const { assets, onLinked, onClose } = props;
  const [refs, setRefs] = useState<string[]>([]);
  const { state, link, stop } = useLinkAssets(onLinked);
  return (
    <LinkDialog
      title={`Relate ${countAssets(assets.length)}`}
      state={state}
      submitLabel="Save"
      canSubmit={refs.length > 0}
      onSubmit={() => link(assets, refs)}
      onStop={stop}
      onClose={onClose}
    >
      <Flex direction="column" gap="4">
        <RelatedPicker value={refs} onChange={setRefs} />
        <Text variant="body-small" color="secondary">
          What the assets are related to already stays.
        </Text>
      </Flex>
    </LinkDialog>
  );
}

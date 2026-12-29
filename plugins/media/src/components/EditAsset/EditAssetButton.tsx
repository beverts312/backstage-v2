import { useAsyncEntity } from '@backstage/plugin-catalog-react';
import { useEntityPermission } from '@backstage/plugin-catalog-react/alpha';
import { Button } from '@backstage/ui';
import { mediaAssetUpdatePermission } from '@beverts312/backstage-plugin-media-common';
import { useState } from 'react';
import { EditAssetDialog } from './EditAssetDialog';

/** Changes the asset of the page, for those who may. */
export function EditAssetButton() {
  const { entity, refresh } = useAsyncEntity();
  const { allowed } = useEntityPermission(mediaAssetUpdatePermission);
  const [isOpen, setIsOpen] = useState(false);
  if (!allowed || !entity) {
    return null;
  }
  return (
    <>
      <Button
        size="small"
        variant="secondary"
        aria-label="Edit asset"
        onPress={() => setIsOpen(true)}
      >
        Edit
      </Button>
      {isOpen && (
        <EditAssetDialog
          entity={entity}
          onClose={() => setIsOpen(false)}
          onChanged={() => {
            setIsOpen(false);
            refresh?.();
          }}
        />
      )}
    </>
  );
}

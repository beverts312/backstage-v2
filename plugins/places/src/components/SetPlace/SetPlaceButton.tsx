import { useAsyncEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button } from '@backstage/ui';
import { placesPlacementWritePermission } from '@beverts312/backstage-plugin-places-common';
import { useState } from 'react';
import { SetPlaceDialog } from './SetPlaceDialog';

/** Says in which place the entity of the page is, for those who may. */
export function SetPlaceButton({ label }: { label: string }) {
  const { entity, refresh } = useAsyncEntity();
  const { allowed } = usePermission({
    permission: placesPlacementWritePermission,
  });
  const [isOpen, setIsOpen] = useState(false);
  if (!allowed || !entity) {
    return null;
  }
  return (
    <>
      <Button
        size="small"
        variant="secondary"
        aria-label={`${label} place`}
        onPress={() => setIsOpen(true)}
      >
        {label}
      </Button>
      {isOpen && (
        <SetPlaceDialog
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

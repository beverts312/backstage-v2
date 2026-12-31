import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  entityPresentationSnapshot,
  useAsyncEntity,
} from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button } from '@backstage/ui';
import { placesPlacementWritePermission } from '@beverts312/backstage-plugin-places-common';
import {
  placesOf,
  SetPlaceDialog,
  useSetPlaces,
} from '@beverts312/backstage-plugin-places-react';
import { useState } from 'react';

/** Says in which place the entity of the page is, for those who may. */
export function SetPlaceButton({ label }: { label: string }) {
  const { entity, refresh } = useAsyncEntity();
  const { allowed } = usePermission({
    permission: placesPlacementWritePermission,
  });
  const [isOpen, setIsOpen] = useState(false);
  const placing = useSetPlaces(() => {
    setIsOpen(false);
    refresh?.();
  });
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
          things={[
            {
              entityRef: stringifyEntityRef(entity),
              title: entityPresentationSnapshot(entity).primaryTitle,
              placeRefs: placesOf(entity),
            },
          ]}
          placing={placing}
          onClose={() => {
            setIsOpen(false);
            placing.reset();
          }}
        />
      )}
    </>
  );
}

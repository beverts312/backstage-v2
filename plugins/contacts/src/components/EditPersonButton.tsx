import { useRouteRef } from '@backstage/frontend-plugin-api';
import { useAsyncEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button, Flex } from '@backstage/ui';
import { peoplePersonWritePermission } from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { rootRouteRef } from '../routes';
import { MergePeopleButton } from './MergePeople';
import { EditPersonDialog } from './PersonForm';

/** Changes the person of the page or merges them, for those who may. */
export function EditPersonButton() {
  const { entity, refresh } = useAsyncEntity();
  const { allowed } = usePermission({
    permission: peoplePersonWritePermission,
  });
  const [isOpen, setIsOpen] = useState(false);
  const listRoute = useRouteRef(rootRouteRef);
  const navigate = useNavigate();
  if (!allowed || !entity) {
    return null;
  }
  return (
    <Flex gap="2">
      <MergePeopleButton
        name={entity.metadata.name}
        onChanged={() => refresh?.()}
      />
      <Button
        size="small"
        variant="secondary"
        aria-label="Edit person"
        onPress={() => setIsOpen(true)}
      >
        Edit
      </Button>
      {isOpen && (
        <EditPersonDialog
          entity={entity}
          onClose={() => setIsOpen(false)}
          onChanged={() => {
            setIsOpen(false);
            refresh?.();
          }}
          onDeleted={() => {
            setIsOpen(false);
            navigate(listRoute?.() ?? '/');
          }}
        />
      )}
    </Flex>
  );
}

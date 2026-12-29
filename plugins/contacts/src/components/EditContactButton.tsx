import { useRouteRef } from '@backstage/frontend-plugin-api';
import { useAsyncEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button } from '@backstage/ui';
import { contactsContactWritePermission } from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { rootRouteRef } from '../routes';
import { EditContactDialog } from './ContactForm';

/** Changes the contact of the page, for those who may. */
export function EditContactButton() {
  const { entity, refresh } = useAsyncEntity();
  const { allowed } = usePermission({
    permission: contactsContactWritePermission,
  });
  const [isOpen, setIsOpen] = useState(false);
  const listRoute = useRouteRef(rootRouteRef);
  const navigate = useNavigate();
  if (!allowed || !entity) {
    return null;
  }
  return (
    <>
      <Button
        size="small"
        variant="secondary"
        aria-label="Edit contact"
        onPress={() => setIsOpen(true)}
      >
        Edit
      </Button>
      {isOpen && (
        <EditContactDialog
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
    </>
  );
}

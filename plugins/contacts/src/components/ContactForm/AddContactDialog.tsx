import { useApi } from '@backstage/frontend-plugin-api';
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
} from '@backstage/ui';
import { getContactRef } from '@beverts312/backstage-plugin-contacts-common';
import { useId } from 'react';
import { contactsApiRef } from '../../api';
import { ChangeStatus } from './ChangeStatus';
import { ContactForm } from './ContactForm';
import { useChange } from './useChange';
import { EMPTY } from './values';

/** Adds a contact. Mount it when it opens, so that it starts empty. */
export function AddContactDialog(props: {
  onClose: () => void;
  /** Once the catalog has it. */
  onAdded: (name: string) => void;
}) {
  const contactsApi = useApi(contactsApiRef);
  const { state, run } = useChange();
  const formId = useId();
  const isSaved = state.status === 'waiting' || state.status === 'late';
  return (
    <Dialog
      isOpen
      onOpenChange={isOpen => !isOpen && props.onClose()}
      width={640}
    >
      <DialogHeader>Add contact</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {!isSaved && (
            <ContactForm
              id={formId}
              initial={EMPTY}
              onSubmit={(name, fields) =>
                run({
                  entityRef: getContactRef(name),
                  save: () => contactsApi.createContact(name, fields),
                  isDone: entity => entity !== undefined,
                  onDone: () => props.onAdded(name),
                })
              }
            />
          )}
        </Flex>
      </DialogBody>
      <ChangeStatus state={state} />
      <DialogFooter>
        <Button variant="secondary" onPress={props.onClose}>
          {isSaved ? 'Close' : 'Cancel'}
        </Button>
        {!isSaved && (
          <Button
            type="submit"
            form={formId}
            isPending={state.status === 'saving'}
          >
            Add
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

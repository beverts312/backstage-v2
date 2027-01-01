import { useApi } from '@backstage/frontend-plugin-api';
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
} from '@backstage/ui';
import { getPersonRef } from '@beverts312/backstage-plugin-contacts-common';
import { useId } from 'react';
import { peopleApiRef } from '../../api';
import { ChangeStatus } from './ChangeStatus';
import { PersonForm } from './PersonForm';
import { useChange } from './useChange';
import { EMPTY } from './values';

/** Adds a person. Mount it when it opens, so that it starts empty. */
export function AddPersonDialog(props: {
  onClose: () => void;
  /** Once the catalog has it. */
  onAdded: (name: string) => void;
}) {
  const peopleApi = useApi(peopleApiRef);
  const { state, run } = useChange();
  const formId = useId();
  const isSaved = state.status === 'waiting' || state.status === 'late';
  return (
    <Dialog
      isOpen
      onOpenChange={isOpen => !isOpen && props.onClose()}
      width={640}
    >
      <DialogHeader>Add person</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {!isSaved && (
            <PersonForm
              id={formId}
              initial={EMPTY}
              onSubmit={(name, fields) =>
                run({
                  entityRef: getPersonRef(name),
                  save: () => peopleApi.createPerson(name, fields),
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

import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Skeleton,
  Text,
} from '@backstage/ui';
import { getContactRef } from '@beverts312/backstage-plugin-contacts-common';
import { useId, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { contactsApiRef } from '../../api';
import { nameOf } from '../../nameOf';
import { ChangeStatus } from './ChangeStatus';
import { ContactForm } from './ContactForm';
import { isConflict, messageOf, useChange } from './useChange';
import { toValues } from './values';

/** Changes or deletes a contact. Mount it when it opens. */
export function EditContactDialog(props: {
  /** As it is in the catalog. The form has it as it is in the repo. */
  entity: Entity;
  onClose: () => void;
  /** Once the catalog has the change. */
  onChanged: () => void;
  /** Once it isn't in the catalog any more. */
  onDeleted: () => void;
}) {
  const { entity, onClose } = props;
  const { name } = entity.metadata;
  const entityRef = getContactRef(name);
  const contactsApi = useApi(contactsApiRef);
  const formId = useId();
  const { state, run, reset } = useChange();
  const [isDeleting, setIsDeleting] = useState(false);
  // Counts how often it was loaded, so that the form starts again with each.
  const [load, setLoad] = useState(0);
  const { value, error, loading } = useAsync(
    () => contactsApi.getContact(name),
    [contactsApi, name, load],
  );
  const contact = loading ? undefined : value;
  const loadError = loading ? undefined : error;
  const isSaved = state.status === 'waiting' || state.status === 'late';
  const isSaving = state.status === 'saving';

  const loadAgain =
    state.status === 'failed' && isConflict(state.error) ? (
      <Button
        variant="secondary"
        onPress={() => {
          reset();
          setIsDeleting(false);
          setLoad(count => count + 1);
        }}
      >
        Discard mine and load again
      </Button>
    ) : undefined;

  let content = null;
  if (loadError) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the contact"
        description={messageOf(loadError)}
      />
    );
  } else if (!contact) {
    content = (
      <div role="status" aria-label="Loading">
        <Skeleton height={200} />
      </div>
    );
  } else if (!isSaved) {
    content = (
      <>
        {isDeleting && (
          <Text>
            Delete {nameOf(entity)}? Their relationships with others go too,
            except those that were added on the other person's page.
          </Text>
        )}
        {/* Kept, so that what was typed is still there after going back. */}
        <div hidden={isDeleting}>
          <Flex direction="column" gap="4">
            <ContactForm
              key={load}
              id={formId}
              name={name}
              initial={toValues(contact.fields)}
              onSubmit={(_, fields) =>
                run({
                  entityRef,
                  save: () =>
                    contactsApi.updateContact(name, contact.version, fields),
                  isDone: (now, before) =>
                    now?.metadata.etag !== before?.metadata.etag,
                  onDone: props.onChanged,
                })
              }
            />
            <Text variant="body-small" color="secondary">
              Other fields and comments stay as they are in{' '}
              <Link
                href={contact.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                the file on GitHub
              </Link>
              .
            </Text>
          </Flex>
        </div>
      </>
    );
  }

  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={640}>
      <DialogHeader>
        {isDeleting ? 'Delete contact' : `Edit ${nameOf(entity)}`}
      </DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {content}
        </Flex>
      </DialogBody>
      <ChangeStatus state={state} action={loadAgain} />
      <DialogFooter>
        {contact && !isSaved && !isDeleting && (
          <Button
            variant="tertiary"
            isDisabled={isSaving}
            onPress={() => {
              reset();
              setIsDeleting(true);
            }}
            style={{ marginInlineEnd: 'auto' }}
          >
            Delete…
          </Button>
        )}
        <Button
          variant="secondary"
          onPress={() => {
            if (isDeleting && !isSaved) {
              reset();
              setIsDeleting(false);
            } else {
              onClose();
            }
          }}
        >
          {isSaved || loadError ? 'Close' : 'Cancel'}
        </Button>
        {contact && !isSaved && !isDeleting && (
          <Button type="submit" form={formId} isPending={isSaving}>
            Save
          </Button>
        )}
        {contact && !isSaved && isDeleting && (
          <Button
            destructive
            isPending={isSaving}
            onPress={() =>
              run({
                entityRef,
                save: () => contactsApi.deleteContact(name, contact.version),
                isDone: deleted => deleted === undefined,
                onDone: props.onDeleted,
              })
            }
          >
            Delete
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

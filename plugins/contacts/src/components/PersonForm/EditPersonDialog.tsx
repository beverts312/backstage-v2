import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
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
import { getPersonRef } from '@beverts312/backstage-plugin-contacts-common';
import { useId, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { peopleApiRef } from '../../api';
import { nameOf } from '../../nameOf';
import { getRelationshipLabel } from '../../relationshipLabels';
import { RelatedPerson } from '../../relationships';
import { ChangeStatus } from './ChangeStatus';
import { PersonForm } from './PersonForm';
import { isConflict, messageOf, useChange } from './useChange';
import { toValues } from './values';

/** Relationships that are in the files of the others, with links to their pages. */
function OthersRelationships({ people }: { people: RelatedPerson[] }) {
  const id = useId();
  if (people.length === 0) {
    return null;
  }
  return (
    <Flex direction="column" gap="2">
      <Text id={id} weight="bold">
        Added on the other person's page
      </Text>
      <Text variant="body-small" color="secondary">
        To change one of these, go to their page.
      </Text>
      <ul
        aria-labelledby={id}
        style={{ margin: 0, paddingInlineStart: 'var(--bui-space-5)' }}
      >
        {people.map(({ ref, type, entity, start, end }) => (
          <li key={`${type} ${ref}`}>
            <Text>
              {getRelationshipLabel(type, { start, end })}:{' '}
              {entity ? (
                <EntityRefLink entityRef={entity} hideIcon>
                  {nameOf(entity)}
                </EntityRefLink>
              ) : (
                parseEntityRef(ref).name
              )}
            </Text>
          </li>
        ))}
      </ul>
    </Flex>
  );
}

/** Changes or deletes a person, or only changes their relationships. Mount it when it opens. */
export function EditPersonDialog(props: {
  /** As it is in the catalog. The form has it as it is in the repo. */
  entity: Entity;
  onClose: () => void;
  /** Once the catalog has the change. */
  onChanged: () => void;
  /** Once it isn't in the catalog any more. Without this, it has no button to delete. */
  onDeleted?: () => void;
  /** Has only the relationships, and lists those of these that are changed elsewhere. */
  relatedPeople?: RelatedPerson[];
}) {
  const { entity, onClose, onDeleted, relatedPeople } = props;
  const { name } = entity.metadata;
  const entityRef = getPersonRef(name);
  const peopleApi = useApi(peopleApiRef);
  const formId = useId();
  const { state, run, reset } = useChange();
  const [isDeleting, setIsDeleting] = useState(false);
  // Counts how often it was loaded, so that the form starts again with each.
  const [load, setLoad] = useState(0);
  const { value, error, loading } = useAsync(
    () => peopleApi.getPerson(name),
    [peopleApi, name, load],
  );
  const person = loading ? undefined : value;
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

  let title = `Edit ${nameOf(entity)}`;
  if (isDeleting) {
    title = 'Delete person';
  } else if (relatedPeople) {
    title = `Edit relationships of ${nameOf(entity)}`;
  }

  let content = null;
  if (loadError) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the person"
        description={messageOf(loadError)}
      />
    );
  } else if (!person) {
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
            <PersonForm
              key={load}
              id={formId}
              name={name}
              initial={toValues(person.fields)}
              onlyRelationships={Boolean(relatedPeople)}
              onSubmit={(_, fields) =>
                run({
                  entityRef,
                  save: () =>
                    peopleApi.updatePerson(name, person.version, fields),
                  isDone: (now, before) =>
                    now?.metadata.etag !== before?.metadata.etag,
                  onDone: props.onChanged,
                })
              }
            />
            {relatedPeople && (
              <OthersRelationships
                people={relatedPeople.filter(
                  ({ ref, type }) =>
                    !person.fields.relationships.some(
                      r => r.target === ref && r.type === type,
                    ),
                )}
              />
            )}
            <Text variant="body-small" color="secondary">
              Other fields and comments stay as they are in{' '}
              <Link href={person.url} target="_blank" rel="noopener noreferrer">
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
      <DialogHeader>{title}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {content}
        </Flex>
      </DialogBody>
      <ChangeStatus state={state} action={loadAgain} />
      <DialogFooter>
        {onDeleted && person && !isSaved && !isDeleting && (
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
        {person && !isSaved && !isDeleting && (
          <Button type="submit" form={formId} isPending={isSaving}>
            Save
          </Button>
        )}
        {onDeleted && person && !isSaved && isDeleting && (
          <Button
            destructive
            isPending={isSaving}
            onPress={() =>
              run({
                entityRef,
                save: () => peopleApi.deletePerson(name, person.version),
                isDone: deleted => deleted === undefined,
                onDone: onDeleted,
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

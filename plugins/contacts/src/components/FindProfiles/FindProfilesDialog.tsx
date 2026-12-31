import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  contactsContactWritePermission,
  getContactRef,
  ProfileSearch,
} from '@beverts312/backstage-plugin-contacts-common';
import { useId, useState } from 'react';
import { contactsApiRef } from '../../api';
import { nameOf } from '../../nameOf';
import { ChangeStatus } from '../ContactForm/ChangeStatus';
import { messageOf, useChange } from '../ContactForm/useChange';
import { SearchResults } from './SearchResults';
import { UsernamesForm } from './UsernamesForm';
import { useProfileSearch } from './useProfileSearch';

function Running({ progress }: Pick<ProfileSearch, 'progress'>) {
  return (
    <Flex direction="column" gap="2">
      <Text role="status">
        {progress?.total
          ? `Searching: ${progress.done} of ${progress.total} checked`
          : 'Searching…'}
      </Text>
      <progress
        aria-label="Search"
        value={progress?.total ? progress.done : undefined}
        max={progress?.total || undefined}
        style={{ width: '100%' }}
      />
      <Text variant="body-small" color="secondary">
        This can take a few minutes. It goes on if you close this.
      </Text>
    </Flex>
  );
}

/** Finds social profiles of a contact, and adds some. Mount it when it opens. */
export function FindProfilesDialog(props: {
  entity: Entity;
  onClose: () => void;
  /** Once the catalog has them. */
  onAdded: () => void;
}) {
  const { entity, onClose, onAdded } = props;
  const { name } = entity.metadata;
  const contactsApi = useApi(contactsApiRef);
  const formId = useId();
  const { allowed: canAdd } = usePermission({
    permission: contactsContactWritePermission,
  });
  const { search, isLoading, isBusy, error, start, cancel, clear } =
    useProfileSearch(name);
  const { state, run, reset } = useChange();
  const [chosen, setChosen] = useState<string[]>([]);
  const isSaving = state.status === 'saving' || state.status === 'waiting';

  const searchAgain = () => {
    reset();
    setChosen([]);
    clear();
  };
  const add = ({ id }: ProfileSearch) =>
    run({
      entityRef: getContactRef(name),
      save: () => contactsApi.addFoundProfiles(name, id, chosen),
      isDone: (now, before) => now?.metadata.etag !== before?.metadata.etag,
      onDone: () => {
        reset();
        setChosen([]);
        onAdded();
      },
    });

  let content;
  if (isLoading) {
    content = (
      <div role="status" aria-label="Loading">
        <Skeleton height={120} />
      </div>
    );
  } else if (!search) {
    content = <UsernamesForm id={formId} entity={entity} onSubmit={start} />;
  } else if (search.state === 'running') {
    content = <Running progress={search.progress} />;
  } else if (search.state === 'done') {
    content = (
      <>
        <Text variant="body-small" color="secondary">
          Searched on {new Date(search.startedAt).toLocaleString()}
        </Text>
        <SearchResults
          entity={entity}
          results={search.results ?? []}
          chosen={chosen}
          onChoose={canAdd ? setChosen : undefined}
          isDisabled={isSaving}
        />
      </>
    );
  } else {
    content = (
      <Text>
        {search.state === 'cancelled'
          ? 'The last search was stopped.'
          : 'The last search failed, or took too long.'}
      </Text>
    );
  }

  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={560}>
      <DialogHeader>Find profiles of {nameOf(entity)}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Something went wrong"
              description={messageOf(error)}
            />
          )}
          {content}
        </Flex>
      </DialogBody>
      <ChangeStatus state={state} />
      <DialogFooter>
        {search && search.state !== 'running' && (
          <Button
            variant="tertiary"
            isDisabled={isSaving}
            onPress={searchAgain}
            style={{ marginInlineEnd: 'auto' }}
          >
            Search again
          </Button>
        )}
        {search?.state === 'running' && (
          <Button
            variant="tertiary"
            isPending={isBusy}
            onPress={() => cancel(search.id)}
            style={{ marginInlineEnd: 'auto' }}
          >
            Stop search
          </Button>
        )}
        <Button variant="secondary" onPress={onClose}>
          Close
        </Button>
        {!isLoading && !search && (
          <Button type="submit" form={formId} isPending={isBusy}>
            Search
          </Button>
        )}
        {search?.state === 'done' && canAdd && (
          <Button
            isDisabled={chosen.length === 0}
            isPending={isSaving}
            onPress={() => add(search)}
          >
            Add selected
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

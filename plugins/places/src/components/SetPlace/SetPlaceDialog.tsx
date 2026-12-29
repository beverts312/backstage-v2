import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
} from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Select,
  Skeleton,
  Text,
} from '@backstage/ui';
import { useState } from 'react';
import useAsync from 'react-use/lib/useAsync';
import { getPlaceOptions, placesOf } from '../../api';
import { SetPlaceState, useSetPlace } from './useSetPlace';

/** Not an entity ref, so never that of a place. */
const NOWHERE = 'none';

/** The backend's own message, rather than that a request failed. */
const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

function Status({ state }: { state: SetPlaceState }) {
  if (state.status === 'failed') {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not save"
        description={messageOf(state.error)}
      />
    );
  }
  if (state.status === 'waiting' || state.status === 'late') {
    return (
      <Alert
        status="info"
        icon
        role="status"
        title="Saved"
        description={
          state.status === 'waiting'
            ? 'Waiting for the catalog to show it. You can close this.'
            : "The catalog doesn't show it yet, but will later."
        }
      />
    );
  }
  return null;
}

/** Chooses the place that something is in. Mount it when it opens. */
export function SetPlaceDialog(props: {
  entity: Entity;
  onClose: () => void;
  /** Once the catalog has the change. */
  onChanged: () => void;
}) {
  const { entity, onClose, onChanged } = props;
  const catalogApi = useApi(catalogApiRef);
  const { state, setPlace } = useSetPlace(entity, onChanged);
  const current = [...new Set(placesOf(entity))];
  const [chosen, setChosen] = useState(
    current.length === 1 ? current[0] : undefined,
  );
  const { value: places, error } = useAsync(
    () => getPlaceOptions(catalogApi),
    [catalogApi],
  );
  const isSaving = state.status === 'saving';
  const isSaved = state.status === 'waiting' || state.status === 'late';
  const isSame = current.length === 1 && chosen === current[0];

  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={480}>
      <DialogHeader>
        Where is {entityPresentationSnapshot(entity).primaryTitle}?
      </DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not load the places"
              description={error.message}
            />
          )}
          {!places && !error && (
            <div role="status" aria-label="Loading places">
              <Skeleton height={60} />
            </div>
          )}
          {places?.length === 0 && (
            <Text>There are no places in the catalog yet.</Text>
          )}
          {places && places.length > 0 && (
            <Select
              label="Place"
              placeholder="Choose a place"
              search={{ placeholder: 'Search places' }}
              options={[
                ...places.map(({ ref, title }) => ({
                  value: ref,
                  label: title,
                })),
                ...(current.length
                  ? [{ value: NOWHERE, label: 'Not in a place' }]
                  : []),
              ]}
              value={chosen ?? null}
              onChange={key => setChosen(key === null ? undefined : `${key}`)}
              isDisabled={isSaving || isSaved}
            />
          )}
          {current.length > 0 && chosen && !isSame && !isSaved && (
            <Text variant="body-small" color="secondary">
              This takes it out of{' '}
              {current.length > 1 ? 'every other place' : 'where it is now'},
              with its position on the floor plan there.
            </Text>
          )}
          <Status state={state} />
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          {isSaved ? 'Close' : 'Cancel'}
        </Button>
        {!isSaved && (
          <Button
            isDisabled={!places || !chosen || isSame}
            isPending={isSaving}
            onPress={() => setPlace(chosen === NOWHERE ? undefined : chosen)}
          >
            Save
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

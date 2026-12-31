import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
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
import { getPlaceOptions } from '../placeOptions';
import { SetPlaces, SetPlacesState } from './useSetPlaces';

/** Not an entity ref, so never that of a place. */
const NOWHERE = 'none';

/** The backend's own message, rather than that a request failed. */
const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

/** How saving goes. Shows nothing before that. @public */
export function SetPlaceStatus({ state }: { state: SetPlacesState }) {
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
            ? 'Waiting for the catalog to show it.'
            : "The catalog doesn't show it yet, but will later."
        }
      />
    );
  }
  return null;
}

/** @public */
export interface ThingToPlace {
  entityRef: string;
  title: string;
  /** Where it is now. */
  placeRefs: string[];
}

/**
 * Chooses the place that one or more things are in. Mount it when it opens, and unmount it
 * once `placing` is done.
 *
 * @public
 */
export function SetPlaceDialog(props: {
  things: ThingToPlace[];
  /** From `useSetPlaces`, which goes on if this closes before the catalog has it. */
  placing: SetPlaces;
  /** The ref of the place to choose at first, if they are in none. */
  suggested?: string;
  onClose: () => void;
}) {
  const { things, placing, suggested, onClose } = props;
  const { state, setPlaces } = placing;
  const catalogApi = useApi(catalogApiRef);
  const current = [...new Set(things.flatMap(({ placeRefs }) => placeRefs))];
  /** Where all of them are, and nowhere else. */
  const common = things.every(({ placeRefs }) => placeRefs.length === 1)
    ? current
    : [];
  const [chosen, setChosen] = useState(
    common.length === 1 ? common[0] : suggested,
  );
  const { value: places, error } = useAsync(
    () => getPlaceOptions(catalogApi),
    [catalogApi],
  );
  const isSaving = state.status === 'saving';
  const isSaved = state.status === 'waiting' || state.status === 'late';
  const isSame = common.length === 1 && chosen === common[0];

  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={480}>
      <DialogHeader>
        {things.length === 1
          ? `Where is ${things[0].title}?`
          : `Where are these ${things.length}?`}
      </DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {things.length > 1 && (
            <Text>{things.map(({ title }) => title).join(', ')}</Text>
          )}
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
          <SetPlaceStatus state={state} />
          {state.status === 'waiting' && <Text>You can close this.</Text>}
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
            onPress={() =>
              setPlaces(
                things.map(({ entityRef }) => ({
                  entityRef,
                  ...(chosen !== NOWHERE && { placeRef: chosen }),
                })),
              )
            }
          >
            Save
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

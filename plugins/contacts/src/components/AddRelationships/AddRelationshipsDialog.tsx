import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Select,
  Text,
  TextField,
} from '@backstage/ui';
import {
  RELATIONSHIP_INVERSES,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { peopleApiRef } from '../../api';
import { nameOf } from '../../nameOf';
import { RELATIONSHIP_LABELS } from '../../relationshipLabels';
import { getTargets, TYPES } from '../../relationships';
import { ChangeStatus } from '../PersonForm/ChangeStatus';
import { useChange } from '../PersonForm/useChange';
import { usePeople } from '../PersonForm/usePeople';
import { hasService } from '../PersonForm/values';

/** Not `other`, as what that means would have to be said for each. */
const OPTIONS = TYPES.filter(type => type !== 'other').map(type => ({
  id: type,
  label: RELATIONSHIP_LABELS[type][0],
}));

/** Gives several people the same relationship with someone. Mount it when it opens. */
export function AddRelationshipsDialog(props: {
  people: Entity[];
  onClose: () => void;
  /** Once it is saved, and the catalog has it or the user doesn't wait for that. */
  onAdded: () => void;
}) {
  const { people, onClose, onAdded } = props;
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  const peopleApi = useApi(peopleApiRef);
  const { state, run } = useChange();
  const [type, setType] = useState<RelationshipType>('friend');
  // Kept while another type is chosen.
  const [service, setService] = useState('');
  const [chosen, setChosen] = useState<string>();
  const refs = people.map(person => stringifyEntityRef(person));
  const options = usePeople([], '').filter(({ id }) => !refs.includes(id));
  const { value: userRef } = useAsync(async () => {
    const { userEntityRef } = await identityApi.getBackstageIdentity();
    return userEntityRef.toLocaleLowerCase('en-US');
  }, [identityApi]);
  // The user at first, if they can be chosen.
  const target = chosen ?? options.find(({ id }) => id === userRef)?.id ?? '';
  const isSaved = state.status === 'waiting' || state.status === 'late';
  const isSaving = state.status === 'saving';
  const close = isSaved ? onAdded : onClose;

  const add = () => {
    // The dialog has what they are to the target, and their files the opposite.
    const inverse = RELATIONSHIP_INVERSES[type];
    run({
      entityRef: refs[0],
      save: () =>
        peopleApi.addRelationships(
          people.map(({ metadata }) => metadata.name),
          {
            type: inverse,
            target,
            service: (hasService(type) && service.trim()) || undefined,
          },
        ),
      isDone: async () => {
        const { items } = await catalogApi.getEntitiesByRefs({
          entityRefs: refs,
        });
        return items.every(
          person => person && getTargets(person, inverse).includes(target),
        );
      },
      onDone: onAdded,
    });
  };

  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && close()} width={520}>
      <DialogHeader>Add relationships</DialogHeader>
      <DialogBody>
        {!isSaved && (
          <Flex direction="column" gap="4">
            <Flex direction="column" gap="1">
              <Text weight="bold">
                {people.length === 1 ? '1 person' : `${people.length} people`}
              </Text>
              <Text color="secondary">{people.map(nameOf).join(', ')}</Text>
            </Flex>
            <Select
              label={
                people.length === 1 ? 'What they are' : 'What each of them is'
              }
              options={OPTIONS}
              selectedKey={type}
              onSelectionChange={key => setType(key as RelationshipType)}
            />
            <Combobox
              label="To whom"
              options={options}
              search
              selectedKey={target || null}
              onSelectionChange={key => setChosen(key ? String(key) : '')}
            />
            {hasService(type) && (
              <TextField
                label={
                  type === 'client'
                    ? 'What the service provider does, such as plumber'
                    : 'What they do, such as plumber'
                }
                value={service}
                onChange={setService}
              />
            )}
            <Text variant="body-small" color="secondary">
              Those who already have this relationship stay as they are.
            </Text>
          </Flex>
        )}
      </DialogBody>
      <ChangeStatus state={state} />
      <DialogFooter>
        <Button variant="secondary" onPress={close}>
          {isSaved ? 'Close' : 'Cancel'}
        </Button>
        {!isSaved && (
          <Button isDisabled={!target} isPending={isSaving} onPress={add}>
            Add
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

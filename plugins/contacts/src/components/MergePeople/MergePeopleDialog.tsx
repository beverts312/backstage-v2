import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Radio,
  RadioGroup,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  getMergeConflicts,
  getPersonRef,
  MergeField,
  mergePeople,
  parsePersonInput,
  PEOPLE_NAMESPACE,
  Person,
  PersonInput,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { peopleApiRef } from '../../api';
import { findDuplicates } from '../../duplicates';
import { nameOf } from '../../nameOf';
import { ChangeStatus } from '../PersonForm/ChangeStatus';
import { isConflict, messageOf, useChange } from '../PersonForm/useChange';

const LABELS: Record<MergeField, string> = {
  displayName: 'Name',
  email: 'Email',
  birthday: 'Birthday',
  location: 'Location',
  title: 'Title',
  company: 'Company',
};
const MAX_SUGGESTIONS = 10;

const ErrorAlert = ({ title, error }: { title: string; error: Error }) => (
  <Alert
    status="danger"
    icon
    role="alert"
    title={title}
    description={messageOf(error)}
  />
);

const Loading = () => (
  <div role="status" aria-label="Loading">
    <Skeleton height={60} />
  </div>
);

/** Whether nothing changes for someone, however it is written. */
function isSamePerson(name: string, a: PersonInput, b: PersonInput) {
  const [x, y] = [a, b].map(fields =>
    JSON.stringify(parsePersonInput(fields, name)),
  );
  return x === y;
}

/** Pairs to start with, so that nobody has to look for them. */
function Suggestions(props: {
  people: Entity[];
  name?: string;
  onChoose: (kept: string, other: string) => void;
}) {
  const { people, name, onChoose } = props;
  const found = findDuplicates(people).flatMap(
    ({ people: [a, b], reasons }) => {
      if (!name || a.metadata.name === name) {
        return [{ kept: a, other: b, reasons }];
      }
      // Whoever it is about is kept, until they swap.
      return b.metadata.name === name ? [{ kept: b, other: a, reasons }] : [];
    },
  );
  if (found.length === 0) {
    return (
      <Text variant="body-small" color="secondary">
        Nobody has the same name, email, phone number or social profile as{' '}
        {name ? 'this person' : 'someone else'}.
      </Text>
    );
  }
  return (
    <Flex direction="column" gap="2">
      <Text weight="bold">These may be the same</Text>
      <ul
        aria-label="Possible duplicates"
        style={{ listStyle: 'none', margin: 0, padding: 0 }}
      >
        {found
          .slice(0, MAX_SUGGESTIONS)
          .map(({ kept: a, other: b, reasons }) => (
            <li key={`${a.metadata.name} ${b.metadata.name}`}>
              <Flex align="center" justify="between" gap="2" py="1">
                <Flex direction="column" gap="0.5">
                  <Text>
                    {nameOf(a)} ({a.metadata.name}) and {nameOf(b)} (
                    {b.metadata.name})
                  </Text>
                  <Text variant="body-small" color="secondary">
                    Same {reasons.join(', ')}
                  </Text>
                </Flex>
                <Button
                  size="small"
                  variant="secondary"
                  aria-label={`Choose ${a.metadata.name} and ${b.metadata.name}`}
                  onPress={() => onChoose(a.metadata.name, b.metadata.name)}
                >
                  Choose
                </Button>
              </Flex>
            </li>
          ))}
      </ul>
      {found.length > MAX_SUGGESTIONS && (
        <Text variant="body-small" color="secondary">
          And {found.length - MAX_SUGGESTIONS} more.
        </Text>
      )}
    </Flex>
  );
}

/** What is different, to choose from, and what happens with the rest. */
function Comparison(props: {
  kept: Person;
  other: Person;
  fromOther: MergeField[];
  onChange: (fromOther: MergeField[]) => void;
}) {
  const { kept, other, fromOther, onChange } = props;
  const conflicts = getMergeConflicts(kept, other);
  return (
    <Flex direction="column" gap="4">
      {conflicts.length > 0 && (
        <Text>These are different. What you don't choose is left out.</Text>
      )}
      {conflicts.map(conflict => (
        <RadioGroup
          key={conflict.field}
          label={LABELS[conflict.field]}
          orientation="horizontal"
          value={fromOther.includes(conflict.field) ? 'other' : 'kept'}
          onChange={value =>
            onChange([
              ...fromOther.filter(field => field !== conflict.field),
              ...(value === 'other' ? [conflict.field] : []),
            ])
          }
        >
          <Radio value="kept">{conflict.kept}</Radio>
          <Radio value="other">{conflict.other}</Radio>
        </RadioGroup>
      ))}
      <Text color="secondary">
        {kept.name} gets all phone numbers, usernames, social profiles,
        companies and relationships of both. {other.name} is deleted, and
        relationships that others have with them move to {kept.name}.
      </Text>
    </Flex>
  );
}

/** Things such as media that name the person, which this doesn't change. */
function Mentions({ name }: { name: string }) {
  const catalogApi = useApi(catalogApiRef);
  const { value } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { 'spec.relatedTo': getPersonRef(name) },
      fields: ['kind', 'metadata.name', 'metadata.namespace', 'metadata.title'],
    });
    return items;
  }, [catalogApi, name]);
  if (!value?.length) {
    return null;
  }
  return (
    <Alert
      status="warning"
      icon
      title={`These are related to ${name}, and have to be changed by hand`}
      description={
        <ul style={{ margin: 0, maxHeight: '8rem', overflow: 'auto' }}>
          {value.map(entity => (
            <li
              key={`${entity.kind}:${entity.metadata.namespace}/${entity.metadata.name}`}
            >
              <EntityRefLink entityRef={entity} target="_blank" />
            </li>
          ))}
        </ul>
      }
    />
  );
}

/** Combines two people. Mount it when it opens. */
export function MergePeopleDialog(props: {
  /** To start with this one. */
  name?: string;
  /** To choose only from these, starting with the first two. */
  among?: string[];
  onClose: () => void;
  /** Once the other one isn't in the catalog any more. */
  onMerged: (kept: string, other: string) => void;
}) {
  const { among, onClose, onMerged } = props;
  const catalogApi = useApi(catalogApiRef);
  const peopleApi = useApi(peopleApiRef);
  const { state, run, reset } = useChange();
  const [names, setNames] = useState({
    kept: props.name ?? among?.[0] ?? '',
    other: among?.[1] ?? '',
  });
  const [fromOther, setFromOther] = useState<MergeField[]>([]);
  const [load, setLoad] = useState(0);
  const { kept: keptName, other: otherName } = names;
  const choose = (kept: string, other: string) => {
    reset();
    setFromOther([]);
    setNames({ kept, other });
  };

  const people = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'user', 'metadata.namespace': PEOPLE_NAMESPACE },
    });
    return items.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  }, [catalogApi]);
  const choices = (people.value ?? []).filter(
    ({ metadata }) => !among || among.includes(metadata.name),
  );
  const isChosen = Boolean(keptName && otherName);
  const loaded = useAsync(
    async () =>
      isChosen
        ? Promise.all([
            peopleApi.getPerson(keptName),
            peopleApi.getPerson(otherName),
          ])
        : undefined,
    [peopleApi, isChosen, keptName, otherName, load],
  );
  // While loading, it still has those before.
  const pair = loaded.loading ? undefined : loaded.value;
  const error = loaded.loading ? undefined : loaded.error;

  const isSaved = state.status === 'waiting' || state.status === 'late';
  const isSaving = state.status === 'saving';
  const picker = (label: string, selected: string, without: string) => ({
    label,
    search: true as const,
    isDisabled: isSaving,
    options: choices
      .filter(({ metadata }) => metadata.name !== without)
      .map(person => ({
        id: person.metadata.name,
        // Those who are the same often have the same name.
        label: `${nameOf(person)} (${person.metadata.name})`,
      })),
    selectedKey: selected || null,
  });

  const merge = ([kept, other]: Person[]) => {
    const fields = mergePeople(kept, other, fromOther);
    const etagOfKept = async () =>
      (await catalogApi.getEntityByRef(getPersonRef(kept.name)))?.metadata.etag;
    let before: string | undefined;
    run({
      entityRef: getPersonRef(other.name),
      save: async () => {
        before = await etagOfKept();
        return peopleApi.mergePeople(
          kept.name,
          kept.version,
          { name: other.name, version: other.version },
          fields,
        );
      },
      // The catalog reads the files of the two one after the other, in any order.
      isDone: async now =>
        now === undefined &&
        (isSamePerson(kept.name, kept.fields, fields) ||
          (await etagOfKept()) !== before),
      onDone: () => onMerged(kept.name, other.name),
    });
  };

  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={640}>
      <DialogHeader>Merge two people</DialogHeader>
      <DialogBody>
        {!isSaved && (
          <Flex direction="column" gap="4">
            {people.error && (
              <ErrorAlert
                title="Could not get the people"
                error={people.error}
              />
            )}
            {people.loading && <Loading />}
            {people.value && (
              <>
                {among && among.length > 2 && (
                  <Text color="secondary">
                    You selected {among.length} people. They are merged two at a
                    time, and the next two are here after these.
                  </Text>
                )}
                <Combobox
                  {...picker('Keep', keptName, otherName)}
                  onSelectionChange={key =>
                    choose(key ? String(key) : '', otherName)
                  }
                />
                <Combobox
                  {...picker(
                    'Merge into them, and delete',
                    otherName,
                    keptName,
                  )}
                  onSelectionChange={key =>
                    choose(keptName, key ? String(key) : '')
                  }
                />
                {isChosen ? (
                  <div>
                    <Button
                      size="small"
                      variant="tertiary"
                      isDisabled={isSaving}
                      onPress={() => choose(otherName, keptName)}
                    >
                      Keep the other one instead
                    </Button>
                  </div>
                ) : (
                  <Suggestions
                    people={choices}
                    name={keptName || otherName}
                    onChoose={choose}
                  />
                )}
              </>
            )}
            {isChosen && loaded.loading && <Loading />}
            {isChosen && error && (
              <ErrorAlert title="Could not get both people" error={error} />
            )}
            {isChosen && pair && (
              <>
                <Comparison
                  kept={pair[0]}
                  other={pair[1]}
                  fromOther={fromOther}
                  onChange={setFromOther}
                />
                <Mentions name={pair[1].name} />
              </>
            )}
          </Flex>
        )}
      </DialogBody>
      <ChangeStatus
        state={state}
        action={
          state.status === 'failed' && isConflict(state.error) ? (
            <Button
              variant="secondary"
              onPress={() => {
                choose(keptName, otherName);
                setLoad(count => count + 1);
              }}
            >
              Load them again
            </Button>
          ) : undefined
        }
      />
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          {isSaved ? 'Close' : 'Cancel'}
        </Button>
        {!isSaved && (
          <Button
            isDisabled={!isChosen || !pair}
            isPending={isSaving}
            onPress={() => pair && merge(pair)}
          >
            Merge
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

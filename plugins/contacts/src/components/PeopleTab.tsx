import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { Content } from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Flex,
  SearchField,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  PEOPLE_NAMESPACE,
  peoplePersonWritePermission,
  getPersonRef,
  getPersonSpec,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { nameOf } from '../nameOf';
import { getConnected, getTypesToUser } from '../relationshipGraph';
import { AddRelationshipsDialog } from './AddRelationships';
import { MergePeopleDialog } from './MergePeople';
import { PersonCard } from './PersonCard';
import { AddPersonDialog } from './PersonForm';
import {
  NOT_SET,
  ToUser,
  ToUserFilter,
  UNCONNECTED,
  useRelationshipFilters,
} from './RelationshipFilters';

/** Their job and where they live. */
function summaryOf(entity: Entity) {
  const person = getPersonSpec(entity);
  const { title, company, location } = person?.success
    ? person.data.details
    : ({} as Record<string, undefined>);
  return [title, company, location].filter(Boolean).join(' · ');
}

/**
 * How many are selected. It is there without any too, so that the cards don't move
 * between the two clicks of a double click.
 */
function SelectionBar(props: {
  selected: string[];
  /** The refs of those that the filters leave. */
  shown: string[];
  onSelect: (selected: string[]) => void;
}) {
  const { selected, shown, onSelect } = props;
  const hidden = selected.filter(ref => !shown.includes(ref));
  return (
    <Flex
      role="group"
      aria-label="Selection"
      gap="3"
      align="center"
      style={{ flexWrap: 'wrap' }}
    >
      <Button
        size="small"
        variant="secondary"
        isDisabled={shown.every(ref => selected.includes(ref))}
        onPress={() => onSelect([...new Set([...selected, ...shown])])}
      >
        Select all shown ({shown.length})
      </Button>
      <Text color="secondary" role="status">
        {selected.length} selected
        {hidden.length > 0 && `, ${hidden.length} of them not shown`}
      </Text>
      <Button
        size="small"
        variant="secondary"
        isDisabled={selected.length === 0}
        onPress={() => onSelect([])}
      >
        Clear selection
      </Button>
    </Flex>
  );
}

function PersonList(props: {
  people: Entity[];
  typesToUser: Map<string, RelationshipType[]>;
  /** The refs of those connected to the user, also through others. */
  connected: Set<string>;
  /** The refs of those who are selected, if the user may change people. */
  selected?: string[];
  onSelect: (selected: string[]) => void;
}) {
  const { people, typesToUser, connected, selected, onSelect } = props;
  const { filters, setFilters } = useRelationshipFilters('list');
  const toUser: ToUser[] = [...filters.toUser, ...filters.without];
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = people.filter(person => {
    const text = `${nameOf(person)} ${summaryOf(person)}`.toLowerCase();
    const ref = stringifyEntityRef(person);
    const types: ToUser[] =
      typesToUser.get(ref) ??
      (connected.has(ref) ? [NOT_SET] : [NOT_SET, UNCONNECTED]);
    return (
      words.every(word => text.includes(word)) &&
      (toUser.length === 0 || types.some(type => toUser.includes(type)))
    );
  });
  return (
    <Flex direction="column" gap="4">
      <Flex gap="3" align="end" style={{ flexWrap: 'wrap' }}>
        <SearchField
          aria-label="Search people"
          placeholder="Search by name, job or location"
          value={query}
          onChange={setQuery}
          style={{ flex: '1 1 16rem', maxWidth: 400 }}
        />
        <ToUserFilter
          value={toUser}
          hasWithout
          onChange={types => setFilters({ toUser: types })}
        />
      </Flex>
      {selected && (
        <SelectionBar
          selected={selected}
          shown={shown.map(person => stringifyEntityRef(person))}
          onSelect={onSelect}
        />
      )}
      {shown.length === 0 && (
        <Text color="secondary">No person matches that.</Text>
      )}
      <ul
        aria-label="People"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(16rem, 1fr))',
          gap: 'var(--bui-space-4)',
          listStyle: 'none',
          margin: 0,
          padding: 0,
        }}
      >
        {shown.map(person => {
          const ref = stringifyEntityRef(person);
          const isSelected = Boolean(selected?.includes(ref));
          return (
            <PersonCard
              key={ref}
              person={person}
              summary={summaryOf(person)}
              isSelected={isSelected}
              onToggle={
                selected &&
                (() =>
                  onSelect(
                    isSelected
                      ? selected.filter(other => other !== ref)
                      : [...selected, ref],
                  ))
              }
            />
          );
        })}
      </ul>
    </Flex>
  );
}

/** The people that the user may see, and a form to add one. */
export function PeopleTab() {
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  const navigate = useNavigate();
  const linkTo = useEntityRefLink();
  const [isAdding, setIsAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [isMerging, setIsMerging] = useState(false);
  const [isRelating, setIsRelating] = useState(false);
  // Counts how often it changed, to get the people again.
  const [changes, setChanges] = useState(0);
  const { allowed } = usePermission({
    permission: peoplePersonWritePermission,
  });
  const { value, error } = useAsync(async () => {
    const [{ items }, { userEntityRef }] = await Promise.all([
      catalogApi.getEntities({
        filter: { kind: 'user', 'metadata.namespace': PEOPLE_NAMESPACE },
      }),
      identityApi.getBackstageIdentity(),
    ]);
    return {
      people: items.sort((a, b) => nameOf(a).localeCompare(nameOf(b))),
      typesToUser: getTypesToUser(userEntityRef, items),
      connected: getConnected(userEntityRef, items),
    };
  }, [catalogApi, identityApi, changes]);

  // In the order of the selection, without those who are gone.
  const selectedPeople = selected.flatMap(
    ref =>
      value?.people.find(person => stringifyEntityRef(person) === ref) ?? [],
  );
  const selectedRefs = selectedPeople.map(person => stringifyEntityRef(person));
  const selectedNames = selectedPeople.map(({ metadata }) => metadata.name);

  let content = (
    <div role="status" aria-label="Loading">
      <Skeleton height={200} />
    </div>
  );
  if (error) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the people"
        description={error.message}
      />
    );
  } else if (value?.people.length === 0) {
    content = (
      <Text color="secondary">There are no people that you may see.</Text>
    );
  } else if (value) {
    content = (
      <PersonList
        {...value}
        selected={allowed ? selectedRefs : undefined}
        onSelect={setSelected}
      />
    );
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        {allowed && (
          <Flex gap="2" style={{ flexWrap: 'wrap' }}>
            <Button onPress={() => setIsAdding(true)}>Add person</Button>
            <Button
              variant="secondary"
              isDisabled={selectedPeople.length < 2}
              onPress={() => setIsMerging(true)}
            >
              Merge
            </Button>
            <Button
              variant="secondary"
              isDisabled={selectedPeople.length === 0}
              onPress={() => setIsRelating(true)}
            >
              Add relationships
            </Button>
          </Flex>
        )}
        {content}
      </Flex>
      {isMerging && selectedPeople.length > 1 && (
        <MergePeopleDialog
          // Starts again with the next two.
          key={selectedNames.join()}
          among={selectedNames}
          onClose={() => setIsMerging(false)}
          onMerged={(kept, other) => {
            const left = selectedNames.filter(name => name !== other);
            if (left.length < 2) {
              setIsMerging(false);
              navigate(linkTo(getPersonRef(kept)));
              return;
            }
            setSelected(
              [kept, ...left.filter(name => name !== kept)].map(getPersonRef),
            );
            setChanges(count => count + 1);
          }}
        />
      )}
      {isRelating && selectedPeople.length > 0 && (
        <AddRelationshipsDialog
          people={selectedPeople}
          onClose={() => setIsRelating(false)}
          onAdded={() => {
            setIsRelating(false);
            setSelected([]);
            setChanges(count => count + 1);
          }}
        />
      )}
      {isAdding && (
        <AddPersonDialog
          onClose={() => setIsAdding(false)}
          onAdded={name => {
            setIsAdding(false);
            navigate(linkTo(getPersonRef(name)));
          }}
        />
      )}
    </Content>
  );
}

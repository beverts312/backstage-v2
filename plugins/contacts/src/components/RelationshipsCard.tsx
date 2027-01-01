import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  EntityRefLink,
  useAsyncEntity,
  useEntity,
} from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Button, Flex, Skeleton, Text } from '@backstage/ui';
import {
  hasEnded,
  isPerson,
  peoplePersonWritePermission,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { nameOf } from '../nameOf';
import {
  COLLEAGUE_LABELS,
  describeMeeting,
  describePeriod,
  getRelationshipLabel,
} from '../relationshipLabels';
import { getRelatedPeople, RelatedPerson } from '../relationships';
import { CompanyPeriod } from './CompanyPeriod';
import { Field, Fields, TitledCard } from './Fields';
import { EditPersonDialog } from './PersonForm';

function Person({ person, self }: { person: RelatedPerson; self: Entity }) {
  const { ref, entity, label, inverseLabel } = person;
  if (!entity) {
    return (
      <Text>
        {parseEntityRef(ref).name}{' '}
        <Text color="secondary">(not in the catalog)</Text>
      </Text>
    );
  }
  const { type: what, service, metThrough, metThroughEntity } = person;
  const notes = [
    label ?? (inverseLabel && `${nameOf(self)} is their ${inverseLabel}`),
    service &&
      (what === 'client' ? `${nameOf(self)} is their ${service}` : service),
    describePeriod(person),
    // With a link below if there is a page to link to.
    metThroughEntity
      ? undefined
      : describeMeeting(person, metThrough && parseEntityRef(metThrough).name),
  ].filter(Boolean);
  return (
    <Flex direction="column" gap="0.5">
      <Text>
        <EntityRefLink entityRef={entity} hideIcon>
          {nameOf(entity)}
        </EntityRefLink>
      </Text>
      {notes.map(note => (
        <Text key={note} variant="body-small" color="secondary">
          {note}
        </Text>
      ))}
      {metThroughEntity && (
        <Text variant="body-small" color="secondary">
          Met through{' '}
          <EntityRefLink entityRef={metThroughEntity} hideIcon>
            {nameOf(metThroughEntity)}
          </EntityRefLink>
        </Text>
      )}
      {person.details?.map(({ type, ...company }, index) => (
        <CompanyPeriod
          key={index}
          {...company}
          role={COLLEAGUE_LABELS[type]}
          isSmall
        />
      ))}
    </Flex>
  );
}

/** Changes the relationships of a person, for those who may. */
function EditRelationshipsButton({ people }: { people: RelatedPerson[] }) {
  const { entity, refresh } = useAsyncEntity();
  const { allowed } = usePermission({
    permission: peoplePersonWritePermission,
  });
  const [isOpen, setIsOpen] = useState(false);
  if (!allowed || !entity) {
    return null;
  }
  return (
    <>
      <Button
        size="small"
        variant="secondary"
        aria-label="Edit relationships"
        onPress={() => setIsOpen(true)}
      >
        Edit
      </Button>
      {isOpen && (
        <EditPersonDialog
          entity={entity}
          relatedPeople={people}
          onClose={() => setIsOpen(false)}
          onChanged={() => {
            setIsOpen(false);
            refresh?.();
          }}
        />
      )}
    </>
  );
}

function RelatedPeople({
  people,
  self,
}: {
  people: RelatedPerson[];
  self: Entity;
}) {
  const types = [...new Set(people.map(({ type }) => type))];
  // Those that are over are apart.
  const groups = types
    .flatMap(type =>
      [false, true].map(isOver =>
        people.filter(p => p.type === type && hasEnded(p) === isOver),
      ),
    )
    .filter(group => group.length > 0);
  return (
    <Fields>
      {groups.map(ofType => {
        const [first] = ofType;
        return (
          <Field
            key={`${first.type} ${hasEnded(first)}`}
            label={getRelationshipLabel(first.type, first, ofType.length)}
          >
            <Flex direction="column" gap="2">
              {ofType.map(person => (
                <Person key={person.ref} person={person} self={self} />
              ))}
            </Flex>
          </Field>
        );
      })}
    </Fields>
  );
}

/**
 * Entity page card with whom a user has relationships with, and links to them.
 *
 * People always have it, with a button to change them for those who may. For
 * other users it renders nothing if there are none.
 *
 * @public
 */
export function RelationshipsCard() {
  const { entity } = useEntity();
  const catalogApi = useApi(catalogApiRef);
  const { value, error, loading } = useAsync(
    () => getRelatedPeople(entity, catalogApi),
    [entity, catalogApi],
  );
  const person = isPerson(entity);

  // While loading, it still has those of the page before.
  const people = loading ? undefined : value;

  let content;
  if (error && !loading) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the relationships"
        description={error.message}
      />
    );
  } else if (people?.length) {
    content = <RelatedPeople people={people} self={entity} />;
  } else if (!person) {
    // Not while loading either, as others mostly have none.
    return null;
  } else if (people) {
    content = <Text color="secondary">None yet</Text>;
  } else {
    content = (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  return (
    <TitledCard
      title="Relationships"
      action={person && <EditRelationshipsButton people={people ?? []} />}
    >
      {content}
    </TitledCard>
  );
}

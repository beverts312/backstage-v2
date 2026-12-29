import { Entity, parseEntityRef, UserEntity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  EntityRefLink,
  useEntity,
} from '@backstage/plugin-catalog-react';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import {
  isContact,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import useAsync from 'react-use/esm/useAsync';
import { getRelatedPeople, RelatedPerson } from '../relationships';
import { Field, Fields, TitledCard } from './Fields';

/** For one, and for more. */
const LABELS: Record<RelationshipType, [string, string]> = {
  spouse: ['Spouse', 'Spouses'],
  partner: ['Partner', 'Partners'],
  parent: ['Parent', 'Parents'],
  child: ['Child', 'Children'],
  sibling: ['Sibling', 'Siblings'],
  friend: ['Friend', 'Friends'],
  colleague: ['Colleague', 'Colleagues'],
  other: ['Other', 'Other'],
};

const nameOf = (entity: Entity) =>
  (entity as UserEntity).spec.profile?.displayName ?? entity.metadata.name;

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
  const note =
    label ?? (inverseLabel && `${nameOf(self)} is their ${inverseLabel}`);
  return (
    <Flex direction="column" gap="0.5">
      <Text>
        <EntityRefLink entityRef={entity} hideIcon>
          {nameOf(entity)}
        </EntityRefLink>
      </Text>
      {note && (
        <Text variant="body-small" color="secondary">
          {note}
        </Text>
      )}
    </Flex>
  );
}

/**
 * Entity page card with whom a user has relationships with, and links to them.
 * Renders nothing if there are none.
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

  // While loading, it still has those of the page before.
  const people = loading ? undefined : value;

  if (error && !loading) {
    return (
      <TitledCard title="Relationships">
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not get the relationships"
          description={error.message}
        />
      </TitledCard>
    );
  }
  if (!people) {
    // Others mostly have none, so for them there is no card until there is one.
    return isContact(entity) && entity.relations?.length ? (
      <TitledCard title="Relationships">
        <div role="status" aria-label="Loading">
          <Skeleton height={36} />
        </div>
      </TitledCard>
    ) : null;
  }
  if (people.length === 0) {
    return null;
  }

  const types = [...new Set(people.map(({ type }) => type))];
  return (
    <TitledCard title="Relationships">
      <Fields>
        {types.map(type => {
          const ofType = people.filter(person => person.type === type);
          return (
            <Field key={type} label={LABELS[type][ofType.length === 1 ? 0 : 1]}>
              <Flex direction="column" gap="2">
                {ofType.map(person => (
                  <Person key={person.ref} person={person} self={entity} />
                ))}
              </Flex>
            </Field>
          );
        })}
      </Fields>
    </TitledCard>
  );
}

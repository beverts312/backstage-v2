import { Entity } from '@backstage/catalog-model';
import { Content } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  EntityRefLink,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Card,
  CardBody,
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
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { nameOf } from '../nameOf';
import { MergePeopleButton } from './MergePeople';
import { AddPersonDialog } from './PersonForm';

/** Their job and where they live. */
function summaryOf(entity: Entity) {
  const person = getPersonSpec(entity);
  const { title, company, location } = person?.success
    ? person.data.details
    : ({} as Record<string, undefined>);
  return [title, company, location].filter(Boolean).join(' · ');
}

function PersonList({ people }: { people: Entity[] }) {
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = people.filter(person => {
    const text = `${nameOf(person)} ${summaryOf(person)}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
  return (
    <Flex direction="column" gap="4">
      <SearchField
        aria-label="Search people"
        placeholder="Search by name, job or location"
        value={query}
        onChange={setQuery}
        style={{ maxWidth: 400 }}
      />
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
        {shown.map(person => (
          <li key={person.metadata.name}>
            <Card style={{ height: '100%' }}>
              <CardBody>
                <Flex direction="column" gap="1">
                  <Text weight="bold">
                    <EntityRefLink entityRef={person} hideIcon>
                      {nameOf(person)}
                    </EntityRefLink>
                  </Text>
                  <Text variant="body-small" color="secondary">
                    {summaryOf(person)}
                  </Text>
                </Flex>
              </CardBody>
            </Card>
          </li>
        ))}
      </ul>
    </Flex>
  );
}

/** The people that the user may see, and a form to add one. */
export function PeopleTab() {
  const catalogApi = useApi(catalogApiRef);
  const navigate = useNavigate();
  const linkTo = useEntityRefLink();
  const [isAdding, setIsAdding] = useState(false);
  const { allowed } = usePermission({
    permission: peoplePersonWritePermission,
  });
  const { value: people, error } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'user', 'metadata.namespace': PEOPLE_NAMESPACE },
    });
    return items.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  }, [catalogApi]);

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
  } else if (people?.length === 0) {
    content = (
      <Text color="secondary">There are no people that you may see.</Text>
    );
  } else if (people) {
    content = <PersonList people={people} />;
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        {allowed && (
          <Flex gap="2">
            <Button onPress={() => setIsAdding(true)}>Add person</Button>
            <MergePeopleButton />
          </Flex>
        )}
        {content}
      </Flex>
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

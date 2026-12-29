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
  CONTACTS_NAMESPACE,
  contactsContactWritePermission,
  getContactRef,
  getPerson,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import { nameOf } from '../nameOf';
import { AddContactDialog } from './ContactForm';

/** Their job and where they live. */
function summaryOf(entity: Entity) {
  const person = getPerson(entity);
  const { title, company, location } = person?.success
    ? person.data.details
    : ({} as Record<string, undefined>);
  return [title, company, location].filter(Boolean).join(' · ');
}

function ContactList({ contacts }: { contacts: Entity[] }) {
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = contacts.filter(contact => {
    const text = `${nameOf(contact)} ${summaryOf(contact)}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
  return (
    <Flex direction="column" gap="4">
      <SearchField
        aria-label="Search contacts"
        placeholder="Search by name, job or location"
        value={query}
        onChange={setQuery}
        style={{ maxWidth: 400 }}
      />
      {shown.length === 0 && (
        <Text color="secondary">No contact matches that.</Text>
      )}
      <ul
        aria-label="Contacts"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(16rem, 1fr))',
          gap: 'var(--bui-space-4)',
          listStyle: 'none',
          margin: 0,
          padding: 0,
        }}
      >
        {shown.map(contact => (
          <li key={contact.metadata.name}>
            <Card style={{ height: '100%' }}>
              <CardBody>
                <Flex direction="column" gap="1">
                  <Text weight="bold">
                    <EntityRefLink entityRef={contact} hideIcon>
                      {nameOf(contact)}
                    </EntityRefLink>
                  </Text>
                  <Text variant="body-small" color="secondary">
                    {summaryOf(contact)}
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

/** The contacts that the user may see, and a form to add one. */
export function ContactsPage() {
  const catalogApi = useApi(catalogApiRef);
  const navigate = useNavigate();
  const linkTo = useEntityRefLink();
  const [isAdding, setIsAdding] = useState(false);
  const { allowed } = usePermission({
    permission: contactsContactWritePermission,
  });
  const { value: contacts, error } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'user', 'metadata.namespace': CONTACTS_NAMESPACE },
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
        title="Could not get the contacts"
        description={error.message}
      />
    );
  } else if (contacts?.length === 0) {
    content = (
      <Text color="secondary">There are no contacts that you may see.</Text>
    );
  } else if (contacts) {
    content = <ContactList contacts={contacts} />;
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        {allowed && (
          <div>
            <Button onPress={() => setIsAdding(true)}>Add contact</Button>
          </div>
        )}
        {content}
      </Flex>
      {isAdding && (
        <AddContactDialog
          onClose={() => setIsAdding(false)}
          onAdded={name => {
            setIsAdding(false);
            navigate(linkTo(getContactRef(name)));
          }}
        />
      )}
    </Content>
  );
}

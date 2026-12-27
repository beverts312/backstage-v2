import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Button,
  Cell,
  Column,
  Link,
  Row,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import { UbiquitiConnectedClient } from '@beverts312/backstage-plugin-ubiquiti-common';
import {
  CLIENT_TYPES,
  ImportableClient,
  isImportable,
  whyNever,
} from './clients';

const COLUMNS = [
  { id: 'name', label: 'Client' },
  { id: 'connection', label: 'Connection' },
  { id: 'since', label: 'Connected since' },
  { id: 'catalog', label: 'Catalog' },
];

const formatTime = (time: string) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

function Name({ client }: { client: UbiquitiConnectedClient }) {
  return (
    <>
      <Text as="p">{client.name}</Text>
      <Text as="p" variant="body-small" color="secondary">
        {[client.ipAddress, client.macAddress].filter(Boolean).join(' · ')}
      </Text>
      {client.hasRandomizedMacAddress && (
        <Text as="p" variant="body-small" color="warning">
          Randomized MAC address, so it may change
        </Text>
      )}
    </>
  );
}

function Connection({ client }: { client: UbiquitiConnectedClient }) {
  return (
    <>
      <Text as="p">{CLIENT_TYPES[client.type]}</Text>
      {client.deviceRef && (
        <EntityRefLink entityRef={client.deviceRef} hideIcon />
      )}
    </>
  );
}

function CatalogStatus(props: {
  client: UbiquitiConnectedClient;
  onLink?: (client: ImportableClient) => void;
}) {
  const { client, onLink } = props;
  const { status, entityRef, pullRequestUrl } = client.catalog;
  switch (status) {
    case 'in-catalog':
      return entityRef ? (
        <EntityRefLink entityRef={entityRef} />
      ) : (
        <Text>In the catalog</Text>
      );
    case 'in-pull-request':
      return (
        <Link href={pullRequestUrl} target="_blank">
          In a pull request
        </Link>
      );
    case 'unknown':
      return <Text color="warning">Not known</Text>;
    default:
      return (
        <>
          <Text as="p" color="secondary">
            {whyNever(client) ?? 'Not in the catalog'}
          </Text>
          {onLink && isImportable(client) && (
            <Button
              variant="tertiary"
              size="small"
              // Its text is in line with the text above.
              style={{ marginLeft: 'calc(-1 * var(--bui-space-2))' }}
              aria-label={`Link ${client.name} to an existing entity`}
              onPress={() => onLink(client)}
            >
              Link to existing entity
            </Button>
          )}
        </>
      );
  }
}

/** The clients, which can be selected if they can be imported. */
export function ClientsTable(props: {
  clients: UbiquitiConnectedClient[];
  /** The IDs of clients. Without it, none can be selected. */
  selected?: Set<string>;
  onSelect: (selected: Set<string>) => void;
  /** Without it, none can be linked to an entity. */
  onLink?: (client: ImportableClient) => void;
}) {
  const { clients, selected, onSelect, onLink } = props;

  const selectAll = () => {
    // A randomized MAC address is only right for one that was picked by hand.
    const ids = clients
      .filter(client => isImportable(client) && !client.hasRandomizedMacAddress)
      .map(({ id }) => id);
    const next = new Set(selected);
    const isDone = ids.every(id => next.has(id));
    ids.forEach(id => (isDone ? next.delete(id) : next.add(id)));
    onSelect(next);
  };

  return (
    <div style={{ overflowX: 'auto' }}>
      <TableRoot
        // Scrolls sideways on a phone.
        style={{ minWidth: 640 }}
        aria-label="Connected clients"
        selectionMode={selected ? 'multiple' : 'none'}
        selectionBehavior="toggle"
        selectedKeys={selected ?? []}
        onSelectionChange={keys =>
          keys === 'all'
            ? selectAll()
            : onSelect(new Set([...keys].map(String)))
        }
        disabledKeys={clients.filter(c => !isImportable(c)).map(({ id }) => id)}
        // Their links still work.
        disabledBehavior="selection"
      >
        <TableHeader columns={COLUMNS}>
          {({ id, label }) => (
            <Column id={id} isRowHeader={id === 'name'}>
              {label}
            </Column>
          )}
        </TableHeader>
        <TableBody>
          {clients.map(client => (
            <Row key={client.id} id={client.id} textValue={client.name}>
              <Cell>
                <Name client={client} />
              </Cell>
              <Cell>
                <Connection client={client} />
              </Cell>
              <Cell>
                <Text>
                  {client.connectedAt ? formatTime(client.connectedAt) : ''}
                </Text>
              </Cell>
              <Cell>
                <CatalogStatus client={client} onLink={onLink} />
              </Cell>
            </Row>
          ))}
        </TableBody>
      </TableRoot>
    </div>
  );
}

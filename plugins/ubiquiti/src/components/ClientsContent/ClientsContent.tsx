import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Button,
  Flex,
  SearchField,
  Select,
  Text,
  VisuallyHidden,
} from '@backstage/ui';
import {
  getUbiquitiSiteOf,
  isUbiquitiSite,
  ubiquitiClientImportPermission,
  ubiquitiEntityAssociatePermission,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useCallback, useMemo, useState } from 'react';
import { ubiquitiApiRef } from '../../api';
import { usePolled } from '../../usePolled';
import { useSiteMembers } from '../../useSiteMembers';
import { AssociateDialog } from '../AssociateDialog';
import { loading, StatusError } from '../parts';
import {
  CLIENT_TYPES,
  ClientFilter,
  filterClients,
  ImportableClient,
  isImportable,
  NO_FILTER,
} from './clients';
import { ClientsTable } from './ClientsTable';
import { ImportDialog } from './ImportDialog';

/** As many as the backend takes. */
const MAX_IMPORTS = 50;

const CATALOG_OPTIONS = [
  { id: '', label: 'All' },
  { id: 'in-catalog', label: 'In the catalog' },
  { id: 'in-pull-request', label: 'In a pull request' },
  { id: 'not-in-catalog', label: 'Not in the catalog' },
];

function Clients(props: { entity: Entity; site: UbiquitiSiteRef }) {
  const { entity, site } = props;
  const { console, site: reference } = site;
  const ubiquitiApi = useApi(ubiquitiApiRef);
  const load = useCallback(async () => {
    const { items } = await ubiquitiApi.listClients({
      console,
      site: reference,
    });
    return items.sort((a, b) => a.name.localeCompare(b.name));
  }, [ubiquitiApi, console, reference]);
  const { value: clients, error, isLoading, reload } = usePolled(load);
  const { value: members } = useSiteMembers(entity);
  const { allowed: canImport } = usePermission({
    permission: ubiquitiClientImportPermission,
  });
  const { allowed: canAssociate } = usePermission({
    permission: ubiquitiEntityAssociatePermission,
  });

  const [filter, setFilter] = useState<ClientFilter>(NO_FILTER);
  const [selected, setSelected] = useState(new Set<string>());
  /** Those in the open dialog, which stay when the list changes. */
  const [importing, setImporting] = useState<ImportableClient[]>();
  const [linking, setLinking] = useState<ImportableClient>();

  const deviceOptions = useMemo(() => {
    const titles = new Map(
      members?.devices.map(({ metadata }) => [metadata.name, metadata.title]),
    );
    const refs = new Set(clients?.flatMap(c => c.deviceRef ?? []));
    return [
      { id: '', label: 'All' },
      ...[...refs]
        .map(ref => {
          const { name } = parseEntityRef(ref);
          return { id: ref, label: titles.get(name) ?? name };
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    ];
  }, [clients, members]);
  const typeOptions = [
    { id: '', label: 'All' },
    ...Object.entries(CLIENT_TYPES)
      .filter(([type]) => clients?.some(client => client.type === type))
      .map(([id, label]) => ({ id, label })),
  ];

  // Also those that the filter hides, as they were selected before.
  const chosen = (clients ?? [])
    .filter(isImportable)
    .filter(({ id }) => selected.has(id));
  const visible = filterClients(clients ?? [], filter);

  let body = loading;
  if (error) {
    body = <StatusError error={error} what="connected clients" />;
  } else if (clients) {
    body = (
      <>
        <Flex gap="3" align="end" style={{ flexWrap: 'wrap' }}>
          <SearchField
            aria-label="Search clients"
            placeholder="Name, IP or MAC address"
            value={filter.search}
            onChange={search => setFilter({ ...filter, search })}
            style={{ flex: '1 1 220px' }}
          />
          <Select
            label="Connection"
            options={typeOptions}
            selectedKey={filter.type}
            onSelectionChange={key =>
              setFilter({ ...filter, type: String(key ?? '') })
            }
          />
          <Select
            label="Connected to"
            options={deviceOptions}
            selectedKey={filter.device}
            onSelectionChange={key =>
              setFilter({ ...filter, device: String(key ?? '') })
            }
          />
          <Select
            label="Catalog"
            options={CATALOG_OPTIONS}
            selectedKey={filter.catalog}
            onSelectionChange={key =>
              setFilter({ ...filter, catalog: String(key ?? '') })
            }
          />
        </Flex>
        {clients.some(({ catalog }) => catalog.status === 'unknown') && (
          <Text color="warning">
            The catalog repo can't be read, so some clients may already be in
            it. They can't be imported now.
          </Text>
        )}
        {visible.length > 0 && (
          <ClientsTable
            clients={visible}
            selected={canImport ? selected : undefined}
            onSelect={setSelected}
            onLink={canAssociate ? setLinking : undefined}
          />
        )}
        {!visible.length && (
          <Text color="secondary">
            {clients.length
              ? 'No client matches the filters.'
              : 'No clients are connected.'}
          </Text>
        )}
      </>
    );
  }

  const total = clients?.length ?? 0;
  let title = 'Connected clients';
  if (clients) {
    const count =
      visible.length === total ? total : `${visible.length} of ${total}`;
    title = `${count} connected ${total === 1 ? 'client' : 'clients'}`;
  }
  return (
    <Flex direction="column" gap="4">
      <Flex
        justify="between"
        align="center"
        gap="3"
        style={{ flexWrap: 'wrap' }}
      >
        <Text as="h2" variant="title-x-small">
          {title}
        </Text>
        {/* A heading can't announce its own changes. */}
        <VisuallyHidden role="status">{clients && title}</VisuallyHidden>
        <Flex gap="2" align="center" style={{ flexWrap: 'wrap' }}>
          {chosen.length > MAX_IMPORTS && (
            <Text color="warning">At most {MAX_IMPORTS} at a time</Text>
          )}
          {chosen.length > 0 && (
            <Button variant="tertiary" onPress={() => setSelected(new Set())}>
              Clear selection
            </Button>
          )}
          <Button variant="secondary" onPress={reload} isPending={isLoading}>
            Refresh
          </Button>
          {canImport && (
            <Button
              variant="primary"
              isDisabled={!chosen.length || chosen.length > MAX_IMPORTS}
              onPress={() => setImporting(chosen)}
            >
              {chosen.length ? `Import ${chosen.length}` : 'Import'}
            </Button>
          )}
        </Flex>
      </Flex>
      {body}
      {linking && (
        <AssociateDialog
          site={site}
          siteEntity={entity}
          client={linking}
          onClose={() => setLinking(undefined)}
          onDone={reload}
        />
      )}
      {importing && (
        <ImportDialog
          site={site}
          clients={importing}
          onClose={() => setImporting(undefined)}
          onImported={() => {
            setSelected(new Set());
            reload();
          }}
        />
      )}
    </Flex>
  );
}

/**
 * Entity page content with the clients that are connected to a UniFi site.
 * Users who may import clients can select some and open a pull request that
 * adds them to the catalog. Those who may associate entities can link a client to
 * an existing one. Renders nothing for other entities.
 *
 * @public
 */
export function UbiquitiClientsContent() {
  const { entity } = useEntity();
  const site = getUbiquitiSiteOf(entity);
  return site && isUbiquitiSite(entity) ? (
    <Clients entity={entity} site={site} />
  ) : null;
}

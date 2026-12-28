import { Content } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Cell,
  CellText,
  ColumnConfig,
  Flex,
  Table,
  Text,
} from '@backstage/ui';
import {
  TemporalError,
  TemporalNamespace,
} from '@beverts312/backstage-plugin-temporal-common';
import { useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { temporalApiRef } from '../api';
import { workflowsRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { formatRetention, rowId } from './format';
import { LoadError } from './LoadError';

const ERRORS: Record<TemporalError, string> = {
  'not-found': 'Not found in Temporal',
  unavailable: "Can't be reached",
};

const STATES = {
  registered: 'Active',
  deprecated: 'Deprecated',
  deleted: 'Deleted',
};

function State({ namespace }: { namespace: TemporalNamespace }) {
  const { error, state } = namespace;
  if (error) {
    return <Text color="warning">{ERRORS[error]}</Text>;
  }
  return (
    <Text color={state === 'registered' ? undefined : 'warning'}>
      {state ? STATES[state] : ''}
    </Text>
  );
}

/** The configured namespaces. If there is only one, goes there. */
export function NamespacesPage() {
  const temporalApi = useApi(temporalApiRef);
  const workflowsLink = useRouteRef(workflowsRouteRef);
  const load = useCallback(() => temporalApi.listNamespaces(), [temporalApi]);
  const { value, error, isLoading, reload } = useLoad(load);

  const failing = value?.connections.filter(connection => connection.error);
  if (value?.items.length === 1 && !value.items[0].error && !failing?.length) {
    return <Navigate to={`${value.items[0].name}/workflows`} replace />;
  }

  const columns: ColumnConfig<TemporalNamespace & { id: string }>[] = [
    {
      id: 'name',
      label: 'Namespace',
      isRowHeader: true,
      cell: ({ name, description }) => (
        <CellText
          title={name}
          description={description}
          href={workflowsLink?.({ namespace: name })}
        />
      ),
    },
    {
      id: 'connection',
      label: 'Connection',
      isHidden: (value?.connections.length ?? 0) < 2,
      cell: ({ connection }) => <CellText title={connection} />,
    },
    {
      id: 'state',
      label: 'State',
      cell: namespace => (
        <Cell>
          <State namespace={namespace} />
        </Cell>
      ),
    },
    {
      id: 'retention',
      label: 'Closed runs are kept for',
      cell: ({ retentionSeconds }) => (
        <CellText title={formatRetention(retentionSeconds)} />
      ),
    },
  ];

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Flex justify="between" align="center" gap="3">
          <Text as="h2" variant="title-small">
            Namespaces
          </Text>
          <Button variant="secondary" onPress={reload} isPending={isLoading}>
            Refresh
          </Button>
        </Flex>
        {failing?.map(({ name }) => (
          <Alert
            key={name}
            status="warning"
            icon
            role="alert"
            title={`The Temporal cluster "${name}" can't be reached`}
            description="Some of its namespaces may not be listed."
          />
        ))}
        {error ? (
          <LoadError error={error} what="Temporal namespaces" />
        ) : (
          <Table
            columnConfig={columns}
            data={value?.items.map(item => ({ ...item, id: rowId(item.name) }))}
            isPending={isLoading}
            isStale={isLoading && !!value}
            pagination={{ type: 'none' }}
            emptyState={
              <Text color="secondary">
                There are no namespaces. They come from{' '}
                <code>temporal.connections</code> in the app config.
              </Text>
            }
          />
        )}
      </Flex>
    </Content>
  );
}

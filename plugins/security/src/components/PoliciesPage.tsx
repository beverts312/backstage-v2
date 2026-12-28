import { Content } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button, Cell, Flex, Row, TableBody, Text } from '@backstage/ui';
import {
  PolicySummary,
  PolicyTarget,
  securityPolicyManagePermission,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { formatDate, STATES } from './format';
import { ImportPoliciesDialog } from './ImportPoliciesDialog';
import {
  DataTable,
  loading,
  LoadError,
  Pages,
  SeverityLabel,
  TwoLines,
} from './parts';

const PAGE_SIZE = 50;

/** `Resource: database (aws)` */
const formatTarget = ({ kind, type, vendor }: PolicyTarget) =>
  [kind, type && `: ${type}`, vendor && ` (${vendor})`]
    .filter(Boolean)
    .join('');

const COLUMNS: Array<{
  id: string;
  label: string;
  width?: string;
  render: (policy: PolicySummary) => ReactNode;
}> = [
  {
    id: 'policy',
    label: 'Policy',
    width: '35%',
    render: ({ id, name }) => <TwoLines title={name} description={id} />,
  },
  {
    id: 'category',
    label: 'Category',
    render: ({ category }) => <Text>{category}</Text>,
  },
  {
    id: 'severity',
    label: 'Severity',
    render: ({ severity }) => <SeverityLabel value={severity} />,
  },
  {
    id: 'targets',
    label: 'Applies to',
    render: ({ targets }) => (
      <Text>{targets.map(formatTarget).join(', ')}</Text>
    ),
  },
  {
    id: 'state',
    label: 'State',
    render: ({ state }) => (
      <Text color={STATES[state].color}>{STATES[state].label}</Text>
    ),
  },
  {
    id: 'updated',
    label: 'Changed',
    render: ({ updatedAt }) => <Text>{formatDate(updatedAt)}</Text>,
  },
];

/** `/security/policies`: every policy. Admins can import them. */
export function PoliciesPage() {
  const securityApi = useApi(securityApiRef);
  const { allowed: canManage } = usePermission({
    permission: securityPolicyManagePermission,
  });
  const [offset, setOffset] = useState(0);
  const [isImporting, setIsImporting] = useState(false);
  const { value, error, reload } = useLoad(
    useCallback(
      () => securityApi.listPolicies({ limit: PAGE_SIZE, offset }),
      [securityApi, offset],
    ),
  );

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the policies" />;
  } else if (value?.totalCount === 0) {
    body = (
      <Text color="secondary">
        There are no policies yet.
        {canManage && ' Import a file to add the first ones.'}
      </Text>
    );
  } else if (value) {
    body = (
      <>
        <DataTable label="Policies" columns={COLUMNS}>
          <TableBody>
            {value.items.map(policy => (
              <Row key={policy.id} id={policy.id} textValue={policy.name}>
                {COLUMNS.map(({ id, render }) => (
                  <Cell key={id}>{render(policy)}</Cell>
                ))}
              </Row>
            ))}
          </TableBody>
        </DataTable>
        <Pages
          pageSize={PAGE_SIZE}
          offset={offset}
          totalCount={value.totalCount}
          onChange={setOffset}
        />
      </>
    );
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Flex justify="between" align="center" gap="3">
          <Text as="h2" variant="title-small">
            Policies
          </Text>
          {canManage && (
            <Button variant="secondary" onPress={() => setIsImporting(true)}>
              Import
            </Button>
          )}
        </Flex>
        {body}
      </Flex>
      {isImporting && (
        <ImportPoliciesDialog
          onClose={() => setIsImporting(false)}
          onImported={reload}
        />
      )}
    </Content>
  );
}

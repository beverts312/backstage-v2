import { Content } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Button,
  ButtonLink,
  Cell,
  Flex,
  Link,
  Row,
  TableBody,
  Text,
} from '@backstage/ui';
import {
  PolicySummary,
  securityPolicyManagePermission,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { securityApiRef } from '../api';
import { newPolicyRouteRef, policyRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { formatDate, formatTarget, STATES } from './format';
import { ImportPoliciesDialog } from './ImportPoliciesDialog';
import { DataTable, loading, LoadError, Pages, SeverityLabel } from './parts';
import { PolicyFilters, usePolicyFilters } from './PolicyFilters';

const PAGE_SIZE = 50;

function PolicyLink({ policy }: { policy: PolicySummary }) {
  const policyRoute = useRouteRef(policyRouteRef);
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text as="p">
        <Link href={policyRoute?.({ policyId: policy.id })}>{policy.name}</Link>
      </Text>
      <Text as="p" variant="body-small" color="secondary">
        {policy.id}
      </Text>
    </div>
  );
}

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
    render: policy => <PolicyLink policy={policy} />,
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

/** `/security/policies`: all policies. Admins can add and import them. */
export function PoliciesPage() {
  const securityApi = useApi(securityApiRef);
  const { allowed: canManage } = usePermission({
    permission: securityPolicyManagePermission,
  });
  const newPolicyRoute = useRouteRef(newPolicyRouteRef);
  const { values, query, offset, update, clear } = usePolicyFilters();
  const hasFilters = Object.keys(query!).length > 0;
  const [isImporting, setIsImporting] = useState(false);
  const { value, error, reload } = useLoad(
    useCallback(
      () => securityApi.listPolicies({ ...query, limit: PAGE_SIZE, offset }),
      [securityApi, query, offset],
    ),
  );

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the policies" />;
  } else if (value?.totalCount === 0 && hasFilters) {
    body = (
      <Flex align="center" gap="2">
        <Text color="secondary">No policies match these filters.</Text>
        <Button variant="secondary" size="small" onPress={clear}>
          Clear filters
        </Button>
      </Flex>
    );
  } else if (value?.totalCount === 0) {
    body = (
      <Text color="secondary">
        There are no policies yet.
        {canManage && ' Add the first one, or import a file.'}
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
          onChange={next => update({ offset: next })}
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
            <Flex gap="2">
              <Button variant="secondary" onPress={() => setIsImporting(true)}>
                Import
              </Button>
              <ButtonLink variant="primary" href={newPolicyRoute?.()}>
                New policy
              </ButtonLink>
            </Flex>
          )}
        </Flex>
        <PolicyFilters values={values} update={update} />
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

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
  ControlStatus,
  ControlStatusCounts,
  FrameworkSummary,
  securityPolicyManagePermission,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { securityApiRef } from '../api';
import { CONTROL_COUNTS, ifAllowed } from '../frameworks';
import { frameworkRouteRef, newFrameworkRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { CONTROL_STATUSES } from './format';
import { ImportPoliciesDialog } from './ImportPoliciesDialog';
import { NotAnAudit } from './NotAnAudit';
import { DataTable, loading, LoadError } from './parts';
import { SecurityLayout } from './SecurityLayout';

const STATUSES = Object.keys(CONTROL_STATUSES) as ControlStatus[];

function FrameworkName({ framework }: { framework: FrameworkSummary }) {
  const { id, name, version } = framework;
  const frameworkRoute = useRouteRef(frameworkRouteRef);
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text as="p">
        <Link href={frameworkRoute?.({ frameworkId: id })}>{name}</Link>
      </Text>
      <Text as="p" variant="body-small" color="secondary">
        {[id, version && `version ${version}`].filter(Boolean).join(' · ')}
      </Text>
    </div>
  );
}

/** How many controls have each status. Each opens the list of them. */
function StatusCounts(props: {
  framework: FrameworkSummary;
  counts?: ControlStatusCounts;
}) {
  const { framework, counts } = props;
  const frameworkRoute = useRouteRef(frameworkRouteRef);
  const path = frameworkRoute?.({ frameworkId: framework.id }) ?? '';
  const found = STATUSES.map(status => ({
    status,
    count: counts?.[CONTROL_COUNTS[status]] ?? 0,
  })).filter(({ count }) => count > 0);
  if (found.length === 0) {
    return <Text color="secondary">No controls</Text>;
  }
  return (
    <Flex gap="4" style={{ flexWrap: 'wrap' }}>
      {found.map(({ status, count }) => (
        <Link key={status} href={`${path}?status=${status}`}>
          {`${CONTROL_STATUSES[status].label}: ${count}`}
        </Link>
      ))}
    </Flex>
  );
}

/** `/security/frameworks`: all frameworks, and how their controls do. */
export function FrameworksPage() {
  const securityApi = useApi(securityApiRef);
  const { allowed: canManage } = usePermission({
    permission: securityPolicyManagePermission,
  });
  const newFrameworkRoute = useRouteRef(newFrameworkRouteRef);
  const [isImporting, setIsImporting] = useState(false);
  const { value, error, reload } = useLoad(
    useCallback(async () => {
      const [frameworks, postures] = await Promise.all([
        securityApi.listFrameworks(),
        ifAllowed(securityApi.listFrameworkPostures()),
      ]);
      return { frameworks, postures };
    }, [securityApi]),
  );

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the frameworks" />;
  } else if (value?.frameworks.length === 0) {
    body = (
      <Text color="secondary">
        There are no frameworks yet.
        {canManage && ' Add the first one, or import a file.'}
      </Text>
    );
  } else if (value) {
    const { frameworks, postures } = value;
    const columns = [
      { id: 'framework', label: 'Framework', width: '30%' },
      { id: 'controls', label: 'Controls' },
      ...(postures
        ? [{ id: 'status', label: 'Status of the controls', width: '55%' }]
        : []),
    ];
    const countsOf = (id: string) =>
      postures?.items.find(({ frameworkId }) => frameworkId === id)?.controls;
    body = (
      <>
        <NotAnAudit isLimited={postures?.isLimited} />
        {!postures && (
          <Text color="secondary">
            You may not see findings, so this doesn't have how the controls do.
          </Text>
        )}
        <DataTable label="Frameworks" columns={columns}>
          <TableBody>
            {frameworks.map(framework => (
              <Row
                key={framework.id}
                id={framework.id}
                textValue={framework.name}
              >
                {[
                  <Cell key="framework">
                    <FrameworkName framework={framework} />
                  </Cell>,
                  <Cell key="controls">
                    <Text>{framework.controlCount}</Text>
                  </Cell>,
                  ...(postures
                    ? [
                        <Cell key="status">
                          <StatusCounts
                            framework={framework}
                            counts={countsOf(framework.id)}
                          />
                        </Cell>,
                      ]
                    : []),
                ]}
              </Row>
            ))}
          </TableBody>
        </DataTable>
      </>
    );
  }

  return (
    <SecurityLayout
      title="Frameworks"
      actions={
        canManage && (
          <Flex gap="2">
            <Button variant="secondary" onPress={() => setIsImporting(true)}>
              Import
            </Button>
            <ButtonLink variant="primary" href={newFrameworkRoute?.()}>
              New framework
            </ButtonLink>
          </Flex>
        )
      }
    >
      {body}
      {isImporting && (
        <ImportPoliciesDialog
          onClose={() => setIsImporting(false)}
          onImported={reload}
        />
      )}
    </SecurityLayout>
  );
}

import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Cell, Row, TableBody, Text } from '@backstage/ui';
import { Policy } from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { formatDate } from './format';
import {
  DataTable,
  loading,
  LoadError,
  Pages,
  Section,
  TwoLines,
} from './parts';

const PAGE_SIZE = 20;

const COLUMNS = [
  { id: 'entity', label: 'Entity', width: '30%' },
  { id: 'finding', label: 'Finding', width: '45%' },
  { id: 'firstSeen', label: 'First seen' },
];

/** The open findings of a policy, on entities that this user may see. */
export function PolicyFailures({ policy }: { policy: Policy }) {
  const securityApi = useApi(securityApiRef);
  const [offset, setOffset] = useState(0);
  const isEnabled = policy.state === 'enabled';
  const { value, error } = useLoad(
    useCallback(
      async () =>
        isEnabled
          ? securityApi.listFindings({
              type: 'policy',
              policyId: policy.id,
              limit: PAGE_SIZE,
              offset,
            })
          : undefined,
      [securityApi, isEnabled, policy.id, offset],
    ),
  );

  let body: ReactNode = loading;
  if (!isEnabled) {
    body = (
      <Text color="secondary">
        Failures are only listed while the policy is enabled.
      </Text>
    );
  } else if (ResponseError.is(error) && error.statusCode === 403) {
    body = <Text color="secondary">You may not see findings.</Text>;
  } else if (error) {
    body = <LoadError error={error} what="where it fails" />;
  } else if (value?.totalCount === 0) {
    body = (
      <Text color="secondary">
        No failures were reported on entities that you may see.
      </Text>
    );
  } else if (value) {
    body = (
      <>
        <DataTable label="Where it fails" columns={COLUMNS}>
          <TableBody>
            {value.items.map(
              ({
                id,
                entityRef,
                message,
                subject,
                firstSeenAt,
                source,
                exemptUntil,
              }) => (
                <Row key={id} id={id} textValue={entityRef}>
                  <Cell>
                    <EntityRefLink entityRef={entityRef} />
                  </Cell>
                  <Cell>
                    <TwoLines
                      title={message ?? 'Failed'}
                      description={[
                        subject,
                        exemptUntil &&
                          `Exempt until ${formatDate(exemptUntil)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  </Cell>
                  <Cell>
                    <TwoLines
                      title={formatDate(firstSeenAt)}
                      description={`by ${source}`}
                    />
                  </Cell>
                </Row>
              ),
            )}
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
    <Section
      title="Where it fails"
      description="Open findings on entities that you may see"
    >
      {body}
    </Section>
  );
}

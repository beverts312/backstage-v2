import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { Cell, Row, TableBody, Text } from '@backstage/ui';
import { VulnerabilitySummary } from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { NoMatches } from './filters';
import { countOf, FIXES, formatDate } from './format';
import {
  DataTable,
  loading,
  LoadError,
  Pages,
  SeverityLabel,
  TwoLines,
} from './parts';
import { SecurityLayout } from './SecurityLayout';
import {
  useVulnerabilityFilters,
  VulnerabilityFilters,
} from './VulnerabilityFilters';
import { VulnerabilityLink } from './VulnerabilityLink';

const PAGE_SIZE = 50;

const COLUMNS = [
  { id: 'vulnerability', label: 'CVE', width: '40%' },
  { id: 'severity', label: 'Severity' },
  { id: 'entities', label: 'Found on' },
  { id: 'fix', label: 'Fix' },
  { id: 'firstSeen', label: 'First seen' },
];

function exemptText(item: VulnerabilitySummary): string | undefined {
  const { exemptEntityCount, isExempt } = item;
  if (isExempt) {
    return 'Exempt';
  }
  return exemptEntityCount > 0 ? `${exemptEntityCount} exempt` : undefined;
}

function VulnerabilitiesTable({ items }: { items: VulnerabilitySummary[] }) {
  return (
    <DataTable label="CVEs" columns={COLUMNS}>
      <TableBody>
        {items.map(item => (
          <Row key={item.id} id={item.id} textValue={item.id}>
            <Cell>
              <VulnerabilityLink
                id={item.id}
                description={[...item.aliases, item.summary]
                  .filter(Boolean)
                  .join(' · ')}
              />
            </Cell>
            <Cell>
              <SeverityLabel value={item.severity} />
            </Cell>
            <Cell>
              <TwoLines
                title={countOf(item.entityCount, 'entity', 'entities')}
                description={exemptText(item)}
              />
            </Cell>
            <Cell>
              <Text color={FIXES[item.fix].color}>{FIXES[item.fix].label}</Text>
            </Cell>
            <Cell>
              <Text>{formatDate(item.firstSeenAt)}</Text>
            </Cell>
          </Row>
        ))}
      </TableBody>
    </DataTable>
  );
}

/** `/security/vulnerabilities`: each open CVE once, worst first. */
export function VulnerabilitiesPage() {
  const securityApi = useApi(securityApiRef);
  const { values, query, offset, update, clear } = useVulnerabilityFilters();
  const { value, error } = useLoad(
    useCallback(
      () =>
        securityApi.listVulnerabilities({ ...query, limit: PAGE_SIZE, offset }),
      [securityApi, query, offset],
    ),
  );

  let body: ReactNode = loading;
  if (ResponseError.is(error) && error.statusCode === 403) {
    body = <Text color="secondary">You may not see findings.</Text>;
  } else if (error) {
    body = <LoadError error={error} what="the CVEs" />;
  } else if (value?.totalCount === 0 && Object.keys(query).length > 0) {
    body = <NoMatches what="CVEs" clear={clear} />;
  } else if (value?.totalCount === 0) {
    body = (
      <Text color="secondary">
        No open CVEs are known on entities whose findings you may see.
      </Text>
    );
  } else if (value) {
    body = (
      <>
        <Text as="p" color="secondary">
          {countOf(value.totalCount, 'CVE', 'CVEs')}
        </Text>
        <VulnerabilitiesTable items={value.items} />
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
    <SecurityLayout title="CVEs">
      <Text as="p" color="secondary">
        Each open CVE once, worst first, with the highest severity that a
        scanner gave it. Exempt entities don't count for that, unless all are.
      </Text>
      <VulnerabilityFilters values={values} update={update} />
      {body}
    </SecurityLayout>
  );
}

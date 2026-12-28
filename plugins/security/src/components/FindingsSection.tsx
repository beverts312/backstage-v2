import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Cell, Row, TableBody, TablePagination, Text } from '@backstage/ui';
import {
  Finding,
  FindingType,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { formatDate } from './format';
import { DataTable, loading, LoadError, Section, SeverityLabel } from './parts';

const PAGE_SIZE = 20;

interface FindingColumn {
  id: string;
  label: string;
  width?: string;
  render: (finding: Finding) => ReactNode;
}

function TwoLines(props: { title: string; description?: string }) {
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text as="p">{props.title}</Text>
      {props.description && (
        <Text as="p" variant="body-small" color="secondary">
          {props.description}
        </Text>
      )}
    </div>
  );
}

const severity: FindingColumn = {
  id: 'severity',
  label: 'Severity',
  render: finding => <SeverityLabel value={finding.severity} />,
};
const part: FindingColumn = {
  id: 'part',
  label: 'Part',
  render: ({ entityRef }) => <EntityRefLink entityRef={entityRef} />,
};
const firstSeen: FindingColumn = {
  id: 'firstSeen',
  label: 'First seen',
  render: ({ firstSeenAt, source }) => (
    <TwoLines title={formatDate(firstSeenAt)} description={`by ${source}`} />
  ),
};

const TYPES: Record<
  FindingType,
  { title: string; none: string; what: string; columns: FindingColumn[] }
> = {
  policy: {
    title: 'Open findings',
    none: 'No open findings.',
    what: 'the findings',
    columns: [
      {
        id: 'finding',
        label: 'Finding',
        width: '40%',
        render: ({ message, subject, policy }) => (
          <TwoLines
            title={message ?? policy?.name ?? ''}
            description={[subject, message && policy?.name]
              .filter(Boolean)
              .join(' · ')}
          />
        ),
      },
      severity,
      firstSeen,
    ],
  },
  vulnerability: {
    title: 'CVEs',
    none: 'No open CVEs.',
    what: 'the CVEs',
    columns: [
      {
        id: 'vulnerability',
        label: 'CVE',
        width: '28%',
        render: ({ vulnerability }) => (
          <TwoLines
            title={vulnerability?.id ?? ''}
            description={vulnerability?.summary}
          />
        ),
      },
      severity,
      {
        id: 'package',
        label: 'Package',
        render: ({ vulnerability, subject }) => (
          <TwoLines
            title={[vulnerability?.package, vulnerability?.installed]
              .filter(Boolean)
              .join(' ')}
            description={subject}
          />
        ),
      },
      {
        id: 'fixed',
        label: 'Fixed in',
        render: ({ vulnerability }) => (
          <Text color={vulnerability?.fixed ? undefined : 'secondary'}>
            {vulnerability?.fixed ?? 'No known fix'}
          </Text>
        ),
      },
      firstSeen,
    ],
  },
};

/** The open findings of one type, the most severe and oldest first. */
export function FindingsSection(props: {
  type: FindingType;
  entityRef: string;
  /** Also those of its parts, with a column that says of which. */
  withParts: boolean;
  /** Whether a scan ever succeeded. If not, having none means nothing. */
  isScanned: boolean;
}) {
  const { type, entityRef, withParts, isScanned } = props;
  const { title, none, what, columns } = TYPES[type];
  const securityApi = useApi(securityApiRef);
  const [offset, setOffset] = useState(0);
  const { value, error } = useLoad(
    useCallback(
      () =>
        securityApi.listFindings({
          type,
          state: 'open',
          sort: 'severity',
          limit: PAGE_SIZE,
          offset,
          ...(withParts ? { applicationRef: entityRef } : { entityRef }),
        }),
      [securityApi, type, entityRef, withParts, offset],
    ),
  );
  const shown = withParts ? [columns[0], part, ...columns.slice(1)] : columns;

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what={what} />;
  } else if (value?.totalCount === 0) {
    body = (
      <Text color="secondary">
        {isScanned ? none : 'Not known: no scan has succeeded yet.'}
      </Text>
    );
  } else if (value) {
    body = (
      <>
        <DataTable label={title} columns={shown}>
          <TableBody>
            {value.items.map(finding => (
              <Row
                key={finding.id}
                id={finding.id}
                textValue={finding.vulnerability?.id ?? finding.message}
              >
                {shown.map(({ id, render }) => (
                  <Cell key={id}>{render(finding)}</Cell>
                ))}
              </Row>
            ))}
          </TableBody>
        </DataTable>
        {value.totalCount > PAGE_SIZE && (
          <TablePagination
            pageSize={PAGE_SIZE}
            showPageSizeOptions={false}
            offset={offset}
            totalCount={value.totalCount}
            hasPreviousPage={offset > 0}
            hasNextPage={offset + PAGE_SIZE < value.totalCount}
            onPreviousPage={() => setOffset(offset - PAGE_SIZE)}
            onNextPage={() => setOffset(offset + PAGE_SIZE)}
          />
        )}
      </>
    );
  }
  return <Section title={title}>{body}</Section>;
}

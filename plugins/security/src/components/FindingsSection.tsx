import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Cell, Row, TableBody, Text } from '@backstage/ui';
import {
  Exemption,
  Finding,
  FindingType,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { ExemptionCell } from './ExemptionCell';
import { formatDate } from './format';
import {
  DataTable,
  loading,
  LoadError,
  Pages,
  Section,
  SeverityLabel,
  TwoLines,
} from './parts';
import { VulnerabilityLink } from './VulnerabilityLink';

const PAGE_SIZE = 20;

interface FindingColumn {
  id: string;
  label: string;
  width?: string;
  render: (finding: Finding) => ReactNode;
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
          <VulnerabilityLink
            id={vulnerability?.id ?? ''}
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
  /** Those that count now, or may later. */
  exemptions: Exemption[];
  /** Another number loads the findings again. */
  version: number;
  /** After an exemption was requested. */
  onChanged: () => void;
}) {
  const { type, entityRef, withParts, isScanned } = props;
  const { exemptions, version, onChanged } = props;
  const { title, none, what, columns } = TYPES[type];
  const securityApi = useApi(securityApiRef);
  const [offset, setOffset] = useState(0);
  const { value, error, reload } = useLoad(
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
  useEffect(() => {
    if (version > 0) {
      reload();
    }
  }, [version, reload]);

  const shown = [
    columns[0],
    ...(withParts ? [part] : []),
    ...columns.slice(1),
    {
      id: 'exemption',
      label: 'Exemption',
      render: (finding: Finding) => (
        <ExemptionCell
          finding={finding}
          exemptions={exemptions}
          onRequested={onChanged}
        />
      ),
    },
  ];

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
        <Pages
          pageSize={PAGE_SIZE}
          offset={offset}
          totalCount={value.totalCount}
          onChange={setOffset}
        />
      </>
    );
  }
  return <Section title={title}>{body}</Section>;
}

import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Cell, Row, TableBody, Text } from '@backstage/ui';
import { PostureSummary } from '@beverts312/backstage-plugin-security-common';
import { ReactNode } from 'react';
import { formatSeverities, formatTime, formatVulnerabilities } from './format';
import { ComplianceLabel, DataTable } from './parts';

const COLUMNS = [
  { id: 'compliance', label: 'Compliance' },
  { id: 'failing', label: 'Failing policies' },
  { id: 'vulnerabilities', label: 'CVEs' },
  { id: 'scanned', label: 'Last scan' },
];

/** How several entities do, in a row each. */
export function PostureTable(props: {
  label: string;
  /** The label of the first column, which has the entities. */
  entityLabel: string;
  summaries: PostureSummary[];
  /** Instead of a link to the entity. */
  renderEntity?: (entityRef: string) => ReactNode;
}) {
  const { label, entityLabel, summaries, renderEntity } = props;
  return (
    <DataTable
      label={label}
      columns={[{ id: 'entity', label: entityLabel, width: '28%' }, ...COLUMNS]}
    >
      <TableBody>
        {summaries.map(summary => {
          const { entityRef, compliance, failing, lastScannedAt } = summary;
          return (
            <Row key={entityRef} id={entityRef} textValue={entityRef}>
              <Cell>
                {renderEntity?.(entityRef) || (
                  <EntityRefLink entityRef={entityRef} />
                )}
              </Cell>
              <Cell>
                <ComplianceLabel value={compliance} />
              </Cell>
              <Cell>
                <Text>
                  {compliance === 'not-applicable'
                    ? '–'
                    : formatSeverities(failing)}
                </Text>
              </Cell>
              <Cell>
                <Text>{formatVulnerabilities(summary)}</Text>
              </Cell>
              <Cell>
                <Text color={lastScannedAt ? undefined : 'secondary'}>
                  {lastScannedAt ? formatTime(lastScannedAt) : 'None'}
                </Text>
              </Cell>
            </Row>
          );
        })}
      </TableBody>
    </DataTable>
  );
}

import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Alert, Cell, Row, TableBody, Text } from '@backstage/ui';
import { ApplicationPosture } from '@beverts312/backstage-plugin-security-common';
import { formatSeverities, formatTime, formatVulnerabilities } from './format';
import { ComplianceLabel, DataTable, Section } from './parts';

const COLUMNS = [
  { id: 'part', label: 'Part', width: '28%' },
  { id: 'compliance', label: 'Compliance' },
  { id: 'failing', label: 'Failing policies' },
  { id: 'vulnerabilities', label: 'CVEs' },
  { id: 'scanned', label: 'Last scan' },
];

/** How each part of a system or component does by itself. */
export function PartsSection(props: { application: ApplicationPosture }) {
  const { parts, hasHiddenParts } = props.application;
  return (
    <Section
      title="Results by part"
      description="Its parts and the resources that they depend on"
    >
      {hasHiddenParts && (
        <Alert
          status="info"
          icon
          mb="3"
          title="Some parts are not shown"
          description="You may not see their results, so they are not counted on this page either."
        />
      )}
      <DataTable label="Results by part" columns={COLUMNS}>
        <TableBody>
          {parts.map((part, index) => (
            <Row
              key={part.entityRef}
              id={part.entityRef}
              textValue={part.entityRef}
            >
              <Cell>
                {index === 0 ? (
                  <Text>This entity itself</Text>
                ) : (
                  <EntityRefLink entityRef={part.entityRef} />
                )}
              </Cell>
              <Cell>
                <ComplianceLabel value={part.compliance} />
              </Cell>
              <Cell>
                <Text>
                  {part.compliance === 'not-applicable'
                    ? '–'
                    : formatSeverities(part.failing)}
                </Text>
              </Cell>
              <Cell>
                <Text>{formatVulnerabilities(part)}</Text>
              </Cell>
              <Cell>
                <Text color={part.lastScannedAt ? undefined : 'secondary'}>
                  {part.lastScannedAt ? formatTime(part.lastScannedAt) : 'None'}
                </Text>
              </Cell>
            </Row>
          ))}
        </TableBody>
      </DataTable>
    </Section>
  );
}

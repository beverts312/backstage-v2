import { useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Cell, Link, Row, TableBody, Text } from '@backstage/ui';
import { Finding } from '@beverts312/backstage-plugin-security-common';
import { policyRouteRef } from '../routes';
import { formatDate } from './format';
import { DataTable, SeverityLabel, TwoLines } from './parts';
import { VulnerabilityLink } from './VulnerabilityLink';

const COLUMNS = [
  { id: 'finding', label: 'Finding', width: '40%' },
  { id: 'entity', label: 'Entity' },
  { id: 'severity', label: 'Severity' },
  { id: 'firstSeen', label: 'First seen' },
];
const EXEMPTION = { id: 'exemption', label: 'Exemption' };

const join = (parts: Array<string | undefined>) =>
  parts.filter(Boolean).join(' · ');

function FindingCell({ finding }: { finding: Finding }) {
  const policyRoute = useRouteRef(policyRouteRef);
  const { policy, vulnerability, message, subject } = finding;
  if (vulnerability) {
    const { id, summary, installed } = vulnerability;
    return (
      <VulnerabilityLink
        id={id}
        description={join([
          [vulnerability.package, installed].filter(Boolean).join(' '),
          subject,
          summary,
        ])}
      />
    );
  }
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text as="p">
        <Link href={policyRoute?.({ policyId: policy!.id })}>
          {policy!.name}
        </Link>
      </Text>
      <Text as="p" variant="body-small" color="secondary">
        {join([subject, message])}
      </Text>
    </div>
  );
}

/** Failures and CVEs of any entity. */
export function FindingsTable(props: {
  label: string;
  findings: Finding[];
  /** Leaves out the column for exemptions, if there can't be any. */
  withoutExemptions?: boolean;
}) {
  const { label, findings, withoutExemptions } = props;
  return (
    <DataTable
      label={label}
      columns={withoutExemptions ? COLUMNS : [...COLUMNS, EXEMPTION]}
    >
      <TableBody>
        {findings.map(finding => (
          <Row
            key={finding.id}
            id={finding.id}
            textValue={finding.vulnerability?.id ?? finding.policy?.name}
          >
            <Cell>
              <FindingCell finding={finding} />
            </Cell>
            <Cell>
              <EntityRefLink entityRef={finding.entityRef} />
            </Cell>
            <Cell>
              <SeverityLabel value={finding.severity} />
            </Cell>
            <Cell>
              <TwoLines
                title={formatDate(finding.firstSeenAt)}
                description={`by ${finding.source}`}
              />
            </Cell>
            {!withoutExemptions && (
              <Cell>
                <Text color={finding.exemptUntil ? 'info' : 'secondary'}>
                  {finding.exemptUntil
                    ? `Exempt until ${formatDate(finding.exemptUntil)}`
                    : 'None'}
                </Text>
              </Cell>
            )}
          </Row>
        ))}
      </TableBody>
    </DataTable>
  );
}

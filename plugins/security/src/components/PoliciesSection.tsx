import { Button, Cell, Row, TableBody, Text } from '@backstage/ui';
import {
  PolicyPosture,
  PolicyStatus,
} from '@beverts312/backstage-plugin-security-common';
import { CSSProperties, useMemo, useState } from 'react';
import { formatTime, SEVERITIES, STATUSES } from './format';
import { DataTable, Section, SeverityLabel, StatusLabel } from './parts';
import { PolicyDialog } from './PolicyDialog';

const COLUMNS = [
  { id: 'policy', label: 'Policy', width: '35%' },
  { id: 'status', label: 'Status' },
  { id: 'severity', label: 'Severity' },
  { id: 'category', label: 'Category' },
  { id: 'checked', label: 'Last checked' },
];

const NAME_STYLE: CSSProperties = {
  height: 'auto',
  padding: 0,
  justifyContent: 'start',
  textAlign: 'start',
  whiteSpace: 'normal',
  textDecoration: 'underline',
  fontWeight: 'inherit',
};

const STATUS_ORDER = Object.keys(STATUSES) as PolicyStatus[];
const SEVERITY_ORDER = Object.keys(SEVERITIES);

/** What needs attention first, and of those the most severe. */
const byUrgency = (a: PolicyPosture, b: PolicyPosture) =>
  STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
  SEVERITY_ORDER.indexOf(a.policy.severity) -
    SEVERITY_ORDER.indexOf(b.policy.severity);

const lastChecked = ({ checks }: PolicyPosture) =>
  checks
    .map(({ checkedAt }) => checkedAt)
    .sort()
    .pop();

/** The policies that apply to an entity itself, and how it does on each. */
export function PoliciesSection(props: {
  policies: PolicyPosture[];
  /** Whether results of parts are shown elsewhere. */
  hasParts: boolean;
}) {
  const { policies, hasParts } = props;
  const sorted = useMemo(() => [...policies].sort(byUrgency), [policies]);
  const [openId, setOpenId] = useState<string>();
  const open = policies.find(({ policy }) => policy.id === openId);
  return (
    <Section
      title="Policies"
      description={hasParts && 'Only of this entity itself, without its parts'}
    >
      {sorted.length ? (
        <DataTable label="Policies" columns={COLUMNS}>
          <TableBody>
            {sorted.map(item => {
              const { id, name, category, severity } = item.policy;
              const checkedAt = lastChecked(item);
              return (
                <Row key={id} id={id} textValue={name}>
                  <Cell>
                    <Button
                      variant="tertiary"
                      size="small"
                      // As wide as the column, and on several lines if needed.
                      style={NAME_STYLE}
                      onPress={() => setOpenId(id)}
                    >
                      {name}
                    </Button>
                  </Cell>
                  <Cell>
                    <StatusLabel value={item.status} />
                  </Cell>
                  <Cell>
                    <SeverityLabel value={severity} />
                  </Cell>
                  <Cell>
                    <Text>{category}</Text>
                  </Cell>
                  <Cell>
                    <Text color={checkedAt ? undefined : 'secondary'}>
                      {checkedAt ? formatTime(checkedAt) : 'Never'}
                    </Text>
                  </Cell>
                </Row>
              );
            })}
          </TableBody>
        </DataTable>
      ) : (
        <Text color="secondary">No policies apply to it.</Text>
      )}
      {open && (
        <PolicyDialog item={open} onClose={() => setOpenId(undefined)} />
      )}
    </Section>
  );
}

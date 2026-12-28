import { Cell, Row, TableBody, Text } from '@backstage/ui';
import {
  Exemption,
  PolicyPosture,
  PolicyStatus,
} from '@beverts312/backstage-plugin-security-common';
import { useMemo, useState } from 'react';
import { findExemption } from '../exemptions';
import { formatTime, SEVERITIES, STATUSES } from './format';
import {
  DataTable,
  NameButton,
  Section,
  SeverityLabel,
  StatusLabel,
} from './parts';
import { PolicyDialog } from './PolicyDialog';
import { RequestExemptionDialog } from './RequestExemptionDialog';

const COLUMNS = [
  { id: 'policy', label: 'Policy', width: '35%' },
  { id: 'status', label: 'Status' },
  { id: 'severity', label: 'Severity' },
  { id: 'category', label: 'Category' },
  { id: 'checked', label: 'Last checked' },
];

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
  entityRef: string;
  policies: PolicyPosture[];
  /** Those of this entity that count now, or may later. */
  exemptions: Exemption[];
  /** After an exemption was requested. */
  onChanged: () => void;
  /** Whether results of parts are shown elsewhere. */
  hasParts: boolean;
}) {
  const { entityRef, policies, exemptions, hasParts, onChanged } = props;
  const sorted = useMemo(() => [...policies].sort(byUrgency), [policies]);
  const [openId, setOpenId] = useState<string>();
  const [requestId, setRequestId] = useState<string>();
  const requested = policies.find(({ policy }) => policy.id === requestId);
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
                    <NameButton name={name} onPress={() => setOpenId(id)} />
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
        <PolicyDialog
          entityRef={entityRef}
          item={open}
          exemption={findExemption(exemptions, {
            entityRef,
            policy: open.policy,
          })}
          onClose={() => setOpenId(undefined)}
          onRequest={() => {
            setOpenId(undefined);
            setRequestId(open.policy.id);
          }}
        />
      )}
      {requested && (
        <RequestExemptionDialog
          subject={{ entityRef, policy: requested.policy }}
          onClose={() => setRequestId(undefined)}
          onRequested={onChanged}
        />
      )}
    </Section>
  );
}

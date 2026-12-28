import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Cell, Row, TableBody, Text } from '@backstage/ui';
import { Exemption } from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useState } from 'react';
import { daysUntil, ENDING_DAYS } from '../exemptions';
import { ExemptionDialog, nameOf } from './ExemptionDialog';
import { EXEMPTION_REASONS, EXEMPTION_STATES, formatDate } from './format';
import { DataTable, NameButton, TwoLines } from './parts';
import { RequestExemptionDialog } from './RequestExemptionDialog';

/** When it ends, and in how many days if that is soon. */
function End({ exemption }: { exemption: Exemption }) {
  const { state, endsAt } = exemption;
  const days = daysUntil(endsAt);
  const isEnding = state === 'active' && days < ENDING_DAYS;
  return (
    <>
      <Text as="p">{formatDate(endsAt)}</Text>
      {isEnding && (
        <Text as="p" variant="body-small" color="warning">
          {days === 0
            ? 'In less than a day'
            : `In ${days} ${days === 1 ? 'day' : 'days'}`}
        </Text>
      )}
    </>
  );
}

const COLUMNS: Array<{
  id: string;
  label: string;
  width?: string;
  render: (exemption: Exemption, open: () => void) => ReactNode;
}> = [
  {
    id: 'subject',
    label: 'Policy or CVE',
    width: '28%',
    render: (exemption, open) => (
      <>
        <NameButton name={nameOf(exemption)} onPress={open} />
        <Text as="p" variant="body-small" color="secondary">
          {exemption.policy?.id ?? exemption.vulnerability?.summary}
        </Text>
      </>
    ),
  },
  {
    id: 'entity',
    label: 'Entity',
    render: ({ entityRef }) => <EntityRefLink entityRef={entityRef} />,
  },
  {
    id: 'state',
    label: 'State',
    render: ({ state }) => (
      <Text color={EXEMPTION_STATES[state].color}>
        {EXEMPTION_STATES[state].label}
      </Text>
    ),
  },
  {
    id: 'reason',
    label: 'Reason',
    render: ({ reason }) => <Text>{EXEMPTION_REASONS[reason]}</Text>,
  },
  {
    id: 'requested',
    label: 'Requested',
    render: ({ steps: [{ createdAt, authorRef }] }) => (
      <TwoLines
        title={formatDate(createdAt)}
        description={`by ${authorRef.replace(/^user:default\//, '')}`}
      />
    ),
  },
  {
    id: 'end',
    label: 'Last day',
    render: exemption => <End exemption={exemption} />,
  },
];

/** Exemptions. Each opens with its history, and what can be done with it. */
export function ExemptionsTable(props: {
  exemptions: Exemption[];
  /** Leaves out the column with the entity. */
  hideEntity?: boolean;
  onChanged: () => void;
}) {
  const { exemptions, hideEntity, onChanged } = props;
  const [open, setOpen] = useState<Exemption>();
  const [extended, setExtended] = useState<Exemption>();
  const columns = COLUMNS.filter(({ id }) => !(hideEntity && id === 'entity'));
  return (
    <>
      <DataTable label="Exemptions" columns={columns}>
        <TableBody>
          {exemptions.map(exemption => (
            <Row
              key={exemption.id}
              id={exemption.id}
              textValue={nameOf(exemption)}
            >
              {columns.map(({ id, render }) => (
                <Cell key={id}>
                  {render(exemption, () => setOpen(exemption))}
                </Cell>
              ))}
            </Row>
          ))}
        </TableBody>
      </DataTable>
      {open && (
        <ExemptionDialog
          exemption={open}
          onClose={() => setOpen(undefined)}
          onChanged={onChanged}
          onExtend={() => {
            setOpen(undefined);
            setExtended(open);
          }}
        />
      )}
      {extended && (
        <RequestExemptionDialog
          subject={extended}
          // The day after, if the last one counts in full.
          startsFrom={new Date(new Date(extended.endsAt).getTime() + 1)}
          onClose={() => setExtended(undefined)}
          onRequested={onChanged}
        />
      )}
    </>
  );
}

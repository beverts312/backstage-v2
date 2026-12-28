import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Button,
  Cell,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Row,
  TableBody,
  Text,
} from '@backstage/ui';
import {
  PolicyRevision,
  PolicySnapshot,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { formatTarget, formatTime, SEVERITIES, STATES } from './format';
import { DataTable, loading, LoadError, Pages, Rows, Section } from './parts';
import { PolicyTexts } from './PolicyTexts';

const PAGE_SIZE = 10;

const COLUMNS = [
  { id: 'when', label: 'When', width: '20%' },
  { id: 'who', label: 'Who', width: '20%' },
  { id: 'what', label: 'What changed', width: '45%' },
  { id: 'view', label: 'Then' },
];

/** What is short enough to show, in the order of the policy page. */
const shortFieldsOf = ({
  content,
  state,
}: PolicySnapshot): Array<[string, string]> => [
  ['State', STATES[state].label],
  ['Name', content.name],
  ['Severity', SEVERITIES[content.severity].label],
  ['Category', content.category],
  ['Applies to', content.targets.map(formatTarget).join(', ')],
  ['Scanner IDs', content.aliases.join(', ') || 'none'],
];

/** One line for each field that is different. */
export function describeChanges(
  { content, state }: PolicySnapshot,
  before: PolicySnapshot,
): string[] {
  const old = new Map(shortFieldsOf(before));
  return [
    ...shortFieldsOf({ content, state })
      .filter(([label, value]) => old.get(label) !== value)
      .map(([label, value]) => `${label}: ${old.get(label)} → ${value}`),
    ...(content.description !== before.content.description
      ? ['What it requires']
      : []),
    ...(content.remediation !== before.content.remediation
      ? ['How to fix it']
      : []),
  ];
}

function RevisionDialog(props: {
  revision: PolicyRevision;
  onClose: () => void;
}) {
  const { snapshot, createdAt } = props.revision;
  return (
    <Dialog isOpen onOpenChange={open => !open && props.onClose()} width={640}>
      <DialogHeader>{`As it was on ${formatTime(createdAt)}`}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Rows rows={shortFieldsOf(snapshot)} />
          <PolicyTexts content={snapshot.content} />
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" slot="close">
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** Who changed a policy, when, why and what, newest first. */
export function PolicyHistory({ policyId }: { policyId: string }) {
  const securityApi = useApi(securityApiRef);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<PolicyRevision>();
  const { value, error } = useLoad(
    useCallback(
      () =>
        // One more, to know what the last one changed.
        securityApi.listPolicyRevisions(policyId, {
          limit: PAGE_SIZE + 1,
          offset,
        }),
      [securityApi, policyId, offset],
    ),
  );

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the history" />;
  } else if (value) {
    body = (
      <>
        <DataTable label="History" columns={COLUMNS}>
          <TableBody>
            {value.items.slice(0, PAGE_SIZE).map((item, index) => {
              const before = value.items[index + 1];
              const changes = before
                ? describeChanges(item.snapshot, before.snapshot)
                : ['Created'];
              return (
                <Row
                  key={item.revision}
                  id={item.revision}
                  textValue={formatTime(item.createdAt)}
                >
                  <Cell>
                    <Text>{formatTime(item.createdAt)}</Text>
                  </Cell>
                  <Cell>
                    <EntityRefLink entityRef={item.authorRef} />
                  </Cell>
                  <Cell>
                    <div style={{ overflowWrap: 'anywhere' }}>
                      {changes.map(change => (
                        <Text as="p" key={change}>
                          {change}
                        </Text>
                      ))}
                      {item.comment && (
                        <Text as="p" variant="body-small" color="secondary">
                          {item.comment}
                        </Text>
                      )}
                    </div>
                  </Cell>
                  <Cell>
                    <Button
                      variant="secondary"
                      size="small"
                      aria-label={`View revision ${item.revision}`}
                      onPress={() => setOpen(item)}
                    >
                      View
                    </Button>
                  </Cell>
                </Row>
              );
            })}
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
    <Section title="History">
      {body}
      {open && (
        <RevisionDialog revision={open} onClose={() => setOpen(undefined)} />
      )}
    </Section>
  );
}

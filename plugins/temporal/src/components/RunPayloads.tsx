import { useApi } from '@backstage/frontend-plugin-api';
import {
  Accordion,
  AccordionGroup,
  AccordionPanel,
  AccordionTrigger,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  TemporalPayload,
  TemporalWorkflowRef,
  TemporalWorkflowRunPayloads,
} from '@beverts312/backstage-plugin-temporal-common';
import { ReactNode, useCallback, useState } from 'react';
import { temporalApiRef } from '../api';
import { useLoad } from '../useLoad';
import { formatSize } from './format';
import { LoadError } from './LoadError';

function Payload({ payload }: { payload: TemporalPayload }) {
  const { encoding, omitted, sizeBytes, value } = payload;
  if (omitted) {
    return (
      <Text color="secondary">
        {omitted === 'too-large'
          ? `Too large to show (${formatSize(sizeBytes)})`
          : `Not JSON, but ${encoding} (${formatSize(sizeBytes)})`}
      </Text>
    );
  }
  return (
    <pre
      // So that it can be scrolled with the keyboard.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      style={{
        margin: 0,
        maxHeight: 400,
        overflow: 'auto',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      }}
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function List({ payloads }: { payloads: TemporalPayload[] }) {
  return payloads.length ? (
    <Flex direction="column" gap="3">
      {payloads.map((payload, index) => (
        <Payload key={index} payload={payload} />
      ))}
    </Flex>
  ) : (
    <Text color="secondary">None</Text>
  );
}

function Memo({ memo }: { memo: TemporalWorkflowRunPayloads['memo'] }) {
  const entries = Object.entries(memo);
  return entries.length ? (
    <Flex direction="column" gap="3">
      {entries.map(([key, payload]) => (
        <div key={key}>
          <Text as="p" weight="bold">
            {key}
          </Text>
          <Payload payload={payload} />
        </div>
      ))}
    </Flex>
  ) : (
    <Text color="secondary">None</Text>
  );
}

type Render = (payloads: TemporalWorkflowRunPayloads) => ReactNode;

const INPUT: [string, Render] = ['Input', p => <List payloads={p.input} />];
const RESULT: [string, Render] = [
  'Result',
  p => <List payloads={p.result ?? []} />,
];
const MEMO: [string, Render] = ['Memo', p => <Memo memo={p.memo} />];

/**
 * The input, result and memo of a run. Only loads them when one is opened, as
 * they can have secrets in them and reading them is audited.
 */
export function RunPayloads(props: {
  namespace: string;
  run: TemporalWorkflowRef;
  hasResult: boolean;
}) {
  const { namespace, run, hasResult } = props;
  const { workflowId, runId } = run;
  const temporalApi = useApi(temporalApiRef);
  const [isOpened, setIsOpened] = useState(false);
  const load = useCallback(
    async () =>
      isOpened
        ? temporalApi.getWorkflowRunPayloads(namespace, { workflowId, runId })
        : undefined,
    [temporalApi, namespace, workflowId, runId, isOpened],
  );
  const { value, error } = useLoad(load);

  const contentOf = (render: Render) => {
    if (error) {
      return <LoadError error={error} what="the input and result" />;
    }
    return value ? (
      render(value)
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={16} width={200} />
      </div>
    );
  };

  return (
    <AccordionGroup allowsMultiple>
      {(hasResult ? [INPUT, RESULT, MEMO] : [INPUT, MEMO]).map(
        ([title, render]) => (
          <Accordion
            key={title}
            onExpandedChange={isExpanded => isExpanded && setIsOpened(true)}
          >
            <AccordionTrigger title={title} />
            <AccordionPanel>{contentOf(render)}</AccordionPanel>
          </Accordion>
        ),
      )}
    </AccordionGroup>
  );
}

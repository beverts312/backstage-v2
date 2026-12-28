import {
  Accordion,
  AccordionGroup,
  AccordionPanel,
  AccordionTrigger,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import { TemporalPayload } from '@beverts312/backstage-plugin-temporal-common';
import { ReactNode, useCallback, useState } from 'react';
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

export function PayloadList({ payloads }: { payloads: TemporalPayload[] }) {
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

export function PayloadMemo({
  memo,
}: {
  memo: Record<string, TemporalPayload>;
}) {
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

/**
 * Sections with payloads. Only loads them when one is opened, as they can have
 * secrets in them and reading them is audited.
 */
export function Payloads<T>(props: {
  /** Must be stable. */
  load: () => Promise<T>;
  what: string;
  sections: Array<[title: string, render: (payloads: T) => ReactNode]>;
}) {
  const { load, what, sections } = props;
  const [isOpened, setIsOpened] = useState(false);
  const loadIfOpened = useCallback(
    async () => (isOpened ? load() : undefined),
    [load, isOpened],
  );
  const { value, error } = useLoad(loadIfOpened);

  const contentOf = (render: (payloads: T) => ReactNode) => {
    if (error) {
      return <LoadError error={error} what={what} />;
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
      {sections.map(([title, render]) => (
        <Accordion
          key={title}
          onExpandedChange={isExpanded => isExpanded && setIsOpened(true)}
        >
          <AccordionTrigger title={title} />
          <AccordionPanel>{contentOf(render)}</AccordionPanel>
        </Accordion>
      ))}
    </AccordionGroup>
  );
}

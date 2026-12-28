import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import { TemporalFailure } from '@beverts312/backstage-plugin-temporal-common';
import { ReactNode } from 'react';

export function InfoCard(props: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {props.title}
        </Text>
      </CardHeader>
      <CardBody>{props.children}</CardBody>
    </Card>
  );
}

/** Label and value. Those without a value are left out. */
export function Rows(props: {
  rows: Array<[label: string, value: ReactNode]>;
}) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-2) var(--bui-space-4)',
        margin: 0,
      }}
    >
      {props.rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt>
              <Text variant="body-small" color="secondary">
                {label}
              </Text>
            </dt>
            <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
              <Text as="div">{value}</Text>
            </dd>
          </div>
        ))}
    </dl>
  );
}

/** An error, then its causes. */
export function Failures({ failures }: { failures: TemporalFailure[] }) {
  return (
    <>
      {failures.map(({ message, type }, index) => (
        <Text
          key={index}
          as="p"
          color={index ? 'secondary' : 'danger'}
          style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {index > 0 && 'Caused by: '}
          {type && `${type}: `}
          {message || 'No message'}
        </Text>
      ))}
    </>
  );
}

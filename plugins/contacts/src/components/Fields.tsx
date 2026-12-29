import { ReactNode } from 'react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';

/** An entity page card with a title. */
export function TitledCard(props: {
  title: string;
  /** At the end of the header. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <Flex justify="between" align="center" gap="4">
          <Text as="h3" variant="title-x-small">
            {props.title}
          </Text>
          {props.action}
        </Flex>
      </CardHeader>
      <CardBody>{props.children}</CardBody>
    </Card>
  );
}

/** A list of {@link Field}s. */
export function Fields({ children }: { children: ReactNode }) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-3) var(--bui-space-6)',
        margin: 0,
      }}
    >
      {children}
    </dl>
  );
}

/** A name, and one or more values of it. */
export function Field(props: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'contents' }}>
      <dt>
        <Text color="secondary">{props.label}</Text>
      </dt>
      <dd style={{ margin: 0, minWidth: 0, overflowWrap: 'anywhere' }}>
        {props.children}
      </dd>
    </div>
  );
}

import { Button, Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import { ReactNode, useEffect, useRef } from 'react';

/** What is at the marker that was chosen. Takes the focus, as it opens from the map. */
export function Selection(props: {
  /** Another one takes the focus again. */
  id: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { id, title, onClose, children } = props;
  const ref = useRef<HTMLDivElement>(null);
  const openedFrom = useRef<Element | null>(null);
  useEffect(() => {
    openedFrom.current = document.activeElement;
    ref.current?.focus();
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [id]);
  const close = () => {
    onClose();
    (openedFrom.current as HTMLElement | null)?.focus?.();
  };
  return (
    <div ref={ref} tabIndex={-1} role="region" aria-label="Chosen on the map">
      <Card>
        <CardHeader>
          <Flex justify="between" align="center" gap="3">
            <Text as="h2" variant="title-x-small">
              {title}
            </Text>
            <Button variant="secondary" size="small" onPress={close}>
              Close
            </Button>
          </Flex>
        </CardHeader>
        <CardBody>{children}</CardBody>
      </Card>
    </div>
  );
}

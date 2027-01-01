import { Flex, Text } from '@backstage/ui';
import { ReactNode, useId } from 'react';

/** A field with what is wrong with it below. */
export function WithError(props: {
  error?: string;
  children: (a11y: {
    isInvalid: boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const { error } = props;
  return (
    <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
      {props.children({
        isInvalid: Boolean(error),
        ...(error && { 'aria-describedby': id }),
      })}
      {error && (
        <Text id={id} variant="body-small" color="danger" role="alert">
          {error}
        </Text>
      )}
    </Flex>
  );
}

import { Flex, Text } from '@backstage/ui';
import { useId } from 'react';

/** An error under a field, announced to screen readers. */
export function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <Text id={id} variant="body-small" color="danger" role="alert">
      {message}
    </Text>
  );
}

/**
 * A native date or time input with a label. Browsers give these their own
 * pickers, and they take typed values in tests.
 */
export function DateTimeInput(props: {
  label: string;
  type: 'date' | 'time';
  value: string;
  onChange: (value: string) => void;
  error?: string;
  isRequired?: boolean;
}) {
  const { label, type, value, onChange, error, isRequired } = props;
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <Flex direction="column" gap="1">
      <label htmlFor={id}>
        <Text variant="body-small" weight="bold">
          {label}
        </Text>
      </label>
      <input
        id={id}
        type={type}
        value={value}
        required={isRequired}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={e => onChange(e.target.value)}
        style={{
          height: 32,
          padding: '0 8px',
          border: '1px solid var(--bui-border-1)',
          borderRadius: 4,
          background: 'var(--bui-bg-neutral-1)',
          color: 'var(--bui-fg-primary)',
          font: 'inherit',
        }}
      />
      <FieldError id={errorId} message={error} />
    </Flex>
  );
}

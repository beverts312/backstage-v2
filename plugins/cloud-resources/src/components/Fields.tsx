import { Text } from '@backstage/ui';
import { ReactNode } from 'react';

/** A label and value row; the value is a node so it can be a link. */
export interface FieldRow {
  label: string;
  value: ReactNode;
  /** Shown after the value, e.g. a status badge. */
  badge?: ReactNode;
}

/** A definition list of label/value rows. */
export function Fields(props: { rows: FieldRow[] }) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: '8px 16px',
        margin: 0,
      }}
    >
      {props.rows.map(row => (
        <div key={row.label} style={{ display: 'contents' }}>
          <dt>
            <Text variant="body-small" color="secondary">
              {row.label}
            </Text>
          </dt>
          <dd
            style={{
              margin: 0,
              overflowWrap: 'anywhere',
              whiteSpace: 'pre-line',
            }}
          >
            <Text variant="body-medium">{row.value}</Text>
            {row.badge && <> {row.badge}</>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

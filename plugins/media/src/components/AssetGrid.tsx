import { ReactNode } from 'react';

/** A list of cards, with as many columns as fit, and one on a phone. */
export function AssetGrid(props: {
  label: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <ul
      aria-label={props.label}
      aria-busy={props.busy}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))',
        gap: 'var(--bui-space-4)',
        listStyle: 'none',
        margin: 0,
        padding: 0,
        opacity: props.busy ? 0.6 : undefined,
      }}
    >
      {props.children}
    </ul>
  );
}

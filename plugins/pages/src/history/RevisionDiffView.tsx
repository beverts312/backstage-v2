import { Flex, Text, VisuallyHidden } from '@backstage/ui';
import { RevisionDiff } from './diffRevisions';

const LINE_STYLES = {
  added: {
    prefix: '+',
    label: 'Added',
    style: {
      background: 'color-mix(in srgb, var(--bui-fg-positive) 15%, transparent)',
    },
  },
  removed: {
    prefix: '−',
    label: 'Removed',
    style: {
      background: 'color-mix(in srgb, var(--bui-fg-negative) 15%, transparent)',
      textDecoration: 'line-through',
    },
  },
  kept: { prefix: ' ', label: undefined, style: {} },
};

/** How a revision's text differs from the revision before it. */
export const RevisionDiffView = ({ diff }: { diff: RevisionDiff }) => {
  if (!diff.changed) {
    return (
      <Text color="secondary">
        No text changes. Formatting may have changed.
      </Text>
    );
  }
  return (
    <Flex direction="column" gap="3">
      {diff.title.changed && (
        <Text variant="body-small">
          Title:{' '}
          {diff.title.before !== undefined && (
            <>
              <del>{diff.title.before}</del> →{' '}
            </>
          )}
          <ins>{diff.title.after}</ins>
        </Text>
      )}
      <Text variant="body-small" color="secondary">
        {diff.added} {diff.added === 1 ? 'line' : 'lines'} added, {diff.removed}{' '}
        removed
      </Text>
      <div
        data-testid="revision-diff"
        style={{
          fontFamily: 'var(--bui-font-monospace)',
          fontSize: 'var(--bui-font-size-2)',
          border: '1px solid var(--bui-border-1)',
          borderRadius: 'var(--bui-radius-2)',
          overflowX: 'auto',
        }}
      >
        {diff.lines.map((line, index) => {
          if (line.kind === 'gap') {
            return (
              <div
                key={index}
                style={{
                  padding: 'var(--bui-space-1) var(--bui-space-3)',
                  color: 'var(--bui-fg-secondary)',
                  background: 'var(--bui-bg-neutral-1)',
                }}
              >
                ⋯ {line.count} unchanged {line.count === 1 ? 'line' : 'lines'}
              </div>
            );
          }
          const { prefix, label, style } = LINE_STYLES[line.kind];
          return (
            <div
              key={index}
              data-kind={line.kind}
              style={{
                display: 'flex',
                gap: 'var(--bui-space-2)',
                padding: '0 var(--bui-space-3)',
                whiteSpace: 'pre-wrap',
                ...style,
              }}
            >
              <span aria-hidden style={{ userSelect: 'none' }}>
                {prefix}
              </span>
              {label && <VisuallyHidden>{label}: </VisuallyHidden>}
              <span>{line.text || ' '}</span>
            </div>
          );
        })}
      </div>
    </Flex>
  );
};

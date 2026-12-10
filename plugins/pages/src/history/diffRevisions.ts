import {
  PageRevision,
  contentToText,
} from '@beverts312/backstage-plugin-pages-common';
import { diffLines } from 'diff';

/** A line of a revision's text, and whether it was added or removed. */
export interface DiffLine {
  kind: 'added' | 'removed' | 'kept';
  text: string;
}

/** Unchanged lines left out between changes. */
export interface DiffGap {
  kind: 'gap';
  count: number;
}

/** How a revision differs from the one before it. */
export interface RevisionDiff {
  title: { before?: string; after: string; changed: boolean };
  /** The changed lines with some unchanged lines around them. */
  lines: Array<DiffLine | DiffGap>;
  added: number;
  removed: number;
  changed: boolean;
}

/** Unchanged lines shown on each side of a change. */
export const CONTEXT_LINES = 3;

function splitLines(value: string) {
  const lines = value.split('\n');
  // A chunk ending in a newline has no line after it.
  if (lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function kindOf(part: { added?: boolean; removed?: boolean }) {
  if (part.added) {
    return 'added' as const;
  }
  return part.removed ? ('removed' as const) : ('kept' as const);
}

/** Leaves out runs of unchanged lines far from any change. */
function withContext(lines: DiffLine[], context: number) {
  const keep = lines.map(line => line.kind !== 'kept');
  lines.forEach((line, index) => {
    if (line.kind === 'kept') {
      return;
    }
    for (
      let near = Math.max(0, index - context);
      near <= Math.min(lines.length - 1, index + context);
      near++
    ) {
      keep[near] = true;
    }
  });
  const result: Array<DiffLine | DiffGap> = [];
  let gap = 0;
  lines.forEach((line, index) => {
    if (keep[index]) {
      if (gap > 0) {
        result.push({ kind: 'gap', count: gap });
        gap = 0;
      }
      result.push(line);
    } else {
      gap++;
    }
  });
  if (gap > 0) {
    result.push({ kind: 'gap', count: gap });
  }
  return result;
}

/**
 * Compares the text of two revisions line by line, as the backend indexes
 * it: one line per block, table cells separated by tabs. Formatting-only
 * changes do not show. Without `before`, the revision is the first one and
 * all of it was added.
 */
export function diffRevisions(
  before: PageRevision | undefined,
  after: PageRevision,
  context = CONTEXT_LINES,
): RevisionDiff {
  const beforeText = before ? contentToText(before.content) : '';
  const afterText = contentToText(after.content);
  const lines: DiffLine[] = diffLines(
    beforeText ? `${beforeText}\n` : '',
    afterText ? `${afterText}\n` : '',
  ).flatMap(part =>
    splitLines(part.value).map(text => ({ kind: kindOf(part), text })),
  );
  const added = lines.filter(line => line.kind === 'added').length;
  const removed = lines.filter(line => line.kind === 'removed').length;
  const titleChanged = before?.title !== after.title;
  return {
    title: { before: before?.title, after: after.title, changed: titleChanged },
    lines: withContext(lines, context),
    added,
    removed,
    changed: titleChanged || added > 0 || removed > 0,
  };
}

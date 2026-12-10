import { PageRevision } from '@beverts312/backstage-plugin-pages-common';
import { doc } from '../__testUtils__';
import { diffRevisions } from './diffRevisions';

function revision(title: string, ...paragraphs: string[]): PageRevision {
  return {
    id: title,
    pageId: 'p',
    title,
    authorRef: 'user:default/alice',
    message: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    content: doc(...paragraphs),
  };
}

describe('diffRevisions', () => {
  it('shows changed lines between revisions', () => {
    const diff = diffRevisions(
      revision('Runbook', 'One', 'Two', 'Three'),
      revision('Runbook', 'One', 'Deux', 'Three', 'Four'),
    );
    expect(diff.lines).toEqual([
      { kind: 'kept', text: 'One' },
      { kind: 'removed', text: 'Two' },
      { kind: 'added', text: 'Deux' },
      { kind: 'kept', text: 'Three' },
      { kind: 'added', text: 'Four' },
    ]);
    expect(diff).toMatchObject({ added: 2, removed: 1, changed: true });
    expect(diff.title.changed).toBe(false);
  });

  it('treats the first revision as all added', () => {
    const diff = diffRevisions(undefined, revision('New', 'Hello'));
    expect(diff.lines).toEqual([{ kind: 'added', text: 'Hello' }]);
    expect(diff.title).toEqual({
      before: undefined,
      after: 'New',
      changed: true,
    });
  });

  it('reports a title-only change', () => {
    const diff = diffRevisions(
      revision('Old', 'Same'),
      revision('New', 'Same'),
    );
    expect(diff).toMatchObject({ added: 0, removed: 0, changed: true });
    expect(diff.title).toEqual({ before: 'Old', after: 'New', changed: true });
  });

  it('reports no change when only formatting changed', () => {
    const before = revision('Same', 'Text');
    const after: PageRevision = {
      ...before,
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Text', marks: [{ type: 'bold' }] },
            ],
          },
        ],
      },
    };
    expect(diffRevisions(before, after).changed).toBe(false);
  });

  it('leaves out unchanged lines far from any change', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `Line ${i + 1}`);
    const changed = [...lines];
    changed[10] = 'Changed';
    const diff = diffRevisions(
      revision('T', ...lines),
      revision('T', ...changed),
      2,
    );
    expect(diff.lines).toEqual([
      { kind: 'gap', count: 8 },
      { kind: 'kept', text: 'Line 9' },
      { kind: 'kept', text: 'Line 10' },
      { kind: 'removed', text: 'Line 11' },
      { kind: 'added', text: 'Changed' },
      { kind: 'kept', text: 'Line 12' },
      { kind: 'kept', text: 'Line 13' },
      { kind: 'gap', count: 7 },
    ]);
  });
});

import {
  PageRevision,
  PageRevisionSummary,
} from '@beverts312/backstage-plugin-pages-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  doc,
  makePageWithContent,
  mockPagesApi,
  renderPages,
} from '../../__testUtils__';
import { REVISIONS_PAGE_SIZE } from '../../history';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const HISTORY = `/pages/${PAGE_ID}/history`;

/** Revision `n` of the page, created on day `n` with paragraph `Step n`. */
function rev(n: number, message: string | null = null): PageRevision {
  return {
    id: `r${n}`,
    pageId: PAGE_ID,
    title: n >= 3 ? 'Runbook v2' : 'Runbook',
    authorRef: n % 2 ? 'user:default/alice' : 'user:default/bob',
    message,
    createdAt: `2026-11-${String(n).padStart(2, '0')}T10:00:00.000Z`,
    content: doc(...Array.from({ length: n }, (_, i) => `Step ${i + 1}`)),
  };
}

const summary = ({ content: _, ...rest }: PageRevision): PageRevisionSummary =>
  rest;

/** A page with revisions 1 to `count`, the newest the latest. */
function setup({
  count = 3,
  publishedRevisionId = 'r2',
}: { count?: number; publishedRevisionId?: string | null } = {}) {
  const api = mockPagesApi();
  const revisions = Array.from({ length: count }, (_, i) => rev(i + 1));
  api.getPage.mockResolvedValue(
    makePageWithContent({
      id: PAGE_ID,
      title: 'Runbook v2',
      latestRevisionId: `r${count}`,
      publishedRevisionId,
      status: publishedRevisionId ? 'published' : 'draft',
    }),
  );
  api.listRevisions.mockImplementation(async (_id, options) => {
    const newestFirst = [...revisions].reverse().map(summary);
    const offset = options?.offset ?? 0;
    return {
      items: newestFirst.slice(offset, offset + (options?.limit ?? 50)),
    };
  });
  api.getRevision.mockImplementation(async (_id, revisionId) => {
    const found = revisions.find(r => r.id === revisionId);
    if (!found) {
      throw new Error(`no ${revisionId}`);
    }
    return found;
  });
  return { api, revisions };
}

async function revisionList() {
  return screen.findByRole('list', { name: 'Revisions' });
}

describe('PageHistoryPage', () => {
  it('lists revisions newest first with author, message and status', async () => {
    const { api, revisions } = setup();
    revisions[0].message = 'First draft';
    renderPages(HISTORY, api);

    const list = await revisionList();
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Latest draft');
    expect(items[0]).toHaveTextContent('alice');
    expect(items[1]).toHaveTextContent('Published');
    expect(items[1]).toHaveTextContent('bob');
    expect(items[2]).toHaveTextContent('First draft');
    expect(api.listRevisions).toHaveBeenCalledWith(PAGE_ID, {
      limit: REVISIONS_PAGE_SIZE,
      offset: 0,
    });
  });

  it('shows the latest revision and its changes from the one before', async () => {
    const { api } = setup();
    renderPages(HISTORY, api);

    const content = await screen.findByTestId('page-content');
    expect(content).toHaveTextContent('Step 3');
    expect(api.getRevision).toHaveBeenCalledWith(PAGE_ID, 'r3');

    await userEvent.click(screen.getByRole('tab', { name: 'Changes' }));
    const diff = await screen.findByTestId('revision-diff');
    expect(within(diff).getByText('Step 3').parentElement).toHaveAttribute(
      'data-kind',
      'added',
    );
    expect(screen.getByText('Runbook v2', { selector: 'ins' })).toBeVisible();
    expect(screen.getByText('Runbook', { selector: 'del' })).toBeVisible();
    // The latest revision cannot be restored, and is not published yet.
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Publish this revision' }),
    ).toBeVisible();
  });

  it('shows an older revision', async () => {
    const { api } = setup();
    renderPages(`${HISTORY}/r1`, api);

    expect(await screen.findByTestId('page-content')).toHaveTextContent(
      'Step 1',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Changes' }));
    // The first revision has nothing before it: all of it was added.
    expect(await screen.findByText('1 line added, 0 removed')).toBeVisible();
    const oldest = within(await revisionList()).getAllByRole('listitem')[2];
    expect(within(oldest).getAllByRole('link')[0]).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('restores a revision as a new one and shows it', async () => {
    const { api, revisions } = setup();
    api.restoreRevision.mockImplementation(async () => {
      revisions.push({ ...rev(1), id: 'r4', message: 'Back to basics' });
      api.getPage.mockResolvedValue(
        makePageWithContent({
          id: PAGE_ID,
          latestRevisionId: 'r4',
          publishedRevisionId: 'r2',
        }),
      );
      return makePageWithContent({ id: PAGE_ID, latestRevisionId: 'r4' });
    });
    renderPages(`${HISTORY}/r1`, api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Restore' }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(
      within(dialog).getByLabelText(/Message/),
      'Back to basics',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Restore' }),
    );

    expect(api.restoreRevision).toHaveBeenCalledWith(
      PAGE_ID,
      'r1',
      'Back to basics',
    );
    const list = await revisionList();
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem')).toHaveLength(4),
    );
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(
      'Back to basics',
    );
    // The new revision is shown, compared with the one before it.
    await waitFor(() =>
      expect(api.getRevision).toHaveBeenCalledWith(PAGE_ID, 'r4'),
    );
  });

  it('publishes a chosen revision', async () => {
    const { api } = setup();
    api.publishPage.mockResolvedValue(
      makePageWithContent({ id: PAGE_ID }).page,
    );
    renderPages(`${HISTORY}/r3`, api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Publish this revision' }),
    );
    expect(api.publishPage).toHaveBeenCalledWith(PAGE_ID, 'r3');
    await waitFor(() => expect(api.getPage).toHaveBeenCalledTimes(2));
  });

  it('loads older revisions on request, and on its own to reach a linked one', async () => {
    const count = REVISIONS_PAGE_SIZE + 5;
    const { api } = setup({ count });
    renderPages(HISTORY, api);

    const list = await revisionList();
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem')).toHaveLength(
        REVISIONS_PAGE_SIZE,
      ),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Load older revisions' }),
    );
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem')).toHaveLength(count),
    );
    expect(
      screen.queryByRole('button', { name: 'Load older revisions' }),
    ).toBeNull();
  });

  it('loads more revisions on its own to show a linked old revision', async () => {
    const count = REVISIONS_PAGE_SIZE + 5;
    const { api } = setup({ count });
    renderPages(`${HISTORY}/r2`, api);

    expect(await screen.findByTestId('page-content')).toHaveTextContent(
      'Step 2',
    );
    expect(api.listRevisions).toHaveBeenCalledWith(PAGE_ID, {
      limit: REVISIONS_PAGE_SIZE,
      offset: REVISIONS_PAGE_SIZE,
    });
    await userEvent.click(screen.getByRole('tab', { name: 'Changes' }));
    expect(await screen.findByText('1 line added, 0 removed')).toBeVisible();
  });

  it('says when a revision does not exist', async () => {
    const { api } = setup();
    renderPages(`${HISTORY}/nope`, api);
    expect(await screen.findByText('Revision not found')).toBeVisible();
  });
});

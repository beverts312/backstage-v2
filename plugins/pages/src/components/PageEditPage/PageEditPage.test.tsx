import { PageWithContent } from '@beverts312/backstage-plugin-pages-common';
import { Editor } from '@tiptap/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  doc,
  makePageWithContent,
  mockPagesApi,
  renderPages,
  responseError,
} from '../../__testUtils__';
import { LEAVE_MESSAGE } from '../../editor/useUnsavedChangesGuard';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const EDIT_PATH = `/pages/${PAGE_ID}/edit`;
/** Longer than the autosave delay. */
const SAVE_TIMEOUT = { timeout: 4000 };

/** The page as saved in revision `revisionId`. */
function revisionOf(
  revisionId: string,
  title = 'Runbook',
  text = 'Step one',
): PageWithContent {
  const value = makePageWithContent(
    { title, latestRevisionId: revisionId },
    doc(text),
  );
  return { ...value, revision: { ...value.revision, id: revisionId } };
}

/** The Tiptap editor in the page. */
async function editor(): Promise<Editor> {
  const content = await screen.findByLabelText('Page content');
  return (content as unknown as { editor: Editor }).editor;
}

describe('PageEditPage', () => {
  it('loads the page into the editor', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(revisionOf('r1', 'Runbook', 'Step one'));
    renderPages(EDIT_PATH, api);

    expect(await screen.findByLabelText('Title')).toHaveValue('Runbook');
    const content = await screen.findByLabelText('Page content');
    expect(content).toHaveAttribute('contenteditable', 'true');
    expect(content).toHaveTextContent('Step one');
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
    expect(screen.getByText('All changes saved')).toBeVisible();
  });

  it('saves edits as a new revision based on the loaded one', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(revisionOf('r1'));
    api.savePageContent.mockResolvedValue(revisionOf('r2', 'Runbook v2'));
    renderPages(EDIT_PATH, api);

    const title = await screen.findByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Runbook v2');
    const e = await editor();
    act(() => {
      e.commands.setContent(doc('Step two'), { emitUpdate: true });
    });
    expect(screen.getByText('Unsaved changes')).toBeVisible();

    await waitFor(
      () => expect(screen.getByText('All changes saved')).toBeVisible(),
      SAVE_TIMEOUT,
    );
    expect(api.savePageContent).toHaveBeenCalledTimes(1);
    expect(api.savePageContent).toHaveBeenCalledWith(PAGE_ID, {
      baseRevisionId: 'r1',
      title: 'Runbook v2',
      content: expect.objectContaining({
        content: [
          expect.objectContaining({
            content: [{ type: 'text', text: 'Step two' }],
          }),
        ],
      }),
    });
  });

  it('asks what to do when someone else saved the page first', async () => {
    const api = mockPagesApi();
    api.getPage
      .mockResolvedValueOnce(revisionOf('r1'))
      .mockResolvedValueOnce(revisionOf('theirs', 'Their title', 'Theirs'));
    api.savePageContent
      .mockRejectedValueOnce(
        await responseError(409, 'ConflictError', 'Page has changed'),
      )
      .mockResolvedValueOnce(revisionOf('r3', 'Mine'));
    renderPages(EDIT_PATH, api);

    const title = await screen.findByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Mine');

    expect(
      await screen.findByText(
        'This page was changed by someone else',
        undefined,
        SAVE_TIMEOUT,
      ),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: 'Keep my changes' }),
    );

    await waitFor(() =>
      expect(api.savePageContent).toHaveBeenLastCalledWith(
        PAGE_ID,
        expect.objectContaining({ baseRevisionId: 'theirs', title: 'Mine' }),
      ),
    );
    await waitFor(() =>
      expect(
        screen.queryByText('This page was changed by someone else'),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('All changes saved')).toBeVisible();
  });

  it('can continue from the other version after a conflict', async () => {
    const api = mockPagesApi();
    api.getPage
      .mockResolvedValueOnce(revisionOf('r1'))
      .mockResolvedValueOnce(revisionOf('theirs', 'Their title', 'Theirs'));
    api.savePageContent.mockRejectedValueOnce(
      await responseError(409, 'ConflictError', 'Page has changed'),
    );
    renderPages(EDIT_PATH, api);

    const title = await screen.findByLabelText('Title');
    await userEvent.type(title, ' (mine)');
    await userEvent.click(
      await screen.findByRole(
        'button',
        { name: 'Use their version' },
        SAVE_TIMEOUT,
      ),
    );

    await waitFor(() => expect(title).toHaveValue('Their title'));
    expect(screen.getByLabelText('Page content')).toHaveTextContent('Theirs');
    expect(screen.getByText('All changes saved')).toBeVisible();
    expect(api.savePageContent).toHaveBeenCalledTimes(1);
  });

  it('saves and returns to the page when done', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(revisionOf('r1'));
    api.savePageContent.mockResolvedValue(revisionOf('r2', 'Renamed'));
    renderPages(EDIT_PATH, api);

    const title = await screen.findByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Renamed');
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));

    // Saved at once, without waiting for autosave.
    expect(api.savePageContent).toHaveBeenCalledWith(
      PAGE_ID,
      expect.objectContaining({ title: 'Renamed' }),
    );
    expect(
      await screen.findByRole('link', { name: 'Edit' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();
  });

  it('requires a title and warns before leaving without one', async () => {
    const api = mockPagesApi();
    api.getPage.mockResolvedValue(revisionOf('r1'));
    api.listPages.mockResolvedValue({ items: [] });
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    renderPages(EDIT_PATH, api);

    const title = await screen.findByLabelText('Title');
    await userEvent.clear(title);
    expect(screen.getByText('Add a title to save your changes')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();

    const link = document.createElement('a');
    link.href = '/pages';
    link.textContent = 'Away';
    document.body.appendChild(link);
    fireEvent.click(link);
    expect(confirm).toHaveBeenCalledWith(LEAVE_MESSAGE);
    expect(api.savePageContent).not.toHaveBeenCalled();
    link.remove();
    confirm.mockRestore();
  });

  it('shows not found for a missing page', async () => {
    const api = mockPagesApi();
    api.getPage.mockRejectedValue(
      await responseError(404, 'NotFoundError', 'Page not found'),
    );
    renderPages(EDIT_PATH, api);
    expect(await screen.findByText('Page not found')).toBeVisible();
  });
});

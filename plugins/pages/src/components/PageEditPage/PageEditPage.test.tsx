import {
  PageAsset,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { Slice } from '@tiptap/pm/model';
import { Editor } from '@tiptap/core';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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

  describe('uploads', () => {
    const ASSET_ID = '33333333-3333-4333-8333-333333333333';
    const ASSET_URL = `http://localhost:7007/api/pages/assets/${ASSET_ID}`;

    function asset(overrides: Partial<PageAsset> = {}): PageAsset {
      return {
        id: ASSET_ID,
        pageId: PAGE_ID,
        filename: 'diagram.png',
        mimeType: 'image/png',
        size: 3,
        createdBy: 'user:default/alice',
        createdAt: '2026-12-11T10:00:00.000Z',
        ...overrides,
      };
    }

    const png = () => new File(['png'], 'diagram.png', { type: 'image/png' });

    /** A promise with its resolve and reject, to finish uploads by hand. */
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    function setup() {
      const api = mockPagesApi();
      api.getPage.mockResolvedValue(revisionOf('r1'));
      api.savePageContent.mockResolvedValue(revisionOf('r2'));
      renderPages(EDIT_PATH, api);
      return api;
    }

    it('uploads an image from the toolbar with progress, then inserts it', async () => {
      const api = setup();
      const upload = deferred<PageAsset>();
      let reportProgress: (fraction: number) => void = () => {};
      api.uploadAsset.mockImplementation(async (_pageId, _file, options) => {
        reportProgress = options!.onProgress!;
        return upload.promise;
      });

      await userEvent.upload(
        await screen.findByTestId('Insert image input'),
        png(),
      );
      expect(api.uploadAsset).toHaveBeenCalledWith(
        PAGE_ID,
        expect.objectContaining({ name: 'diagram.png' }),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(screen.getByText('Uploading diagram.png')).toBeVisible();
      act(() => reportProgress(0.5));
      expect(
        screen.getByRole('progressbar', { name: 'Uploading diagram.png' }),
      ).toHaveAttribute('value', '0.5');
      expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();

      await act(async () => upload.resolve(asset()));
      await waitFor(() =>
        expect(screen.queryByText('Uploading diagram.png')).toBeNull(),
      );
      const content = screen.getByLabelText('Page content');
      expect(within(content).getByRole('img')).toHaveAttribute(
        'src',
        ASSET_URL,
      );
      await waitFor(
        () =>
          expect(api.savePageContent).toHaveBeenCalledWith(
            PAGE_ID,
            expect.objectContaining({
              content: expect.objectContaining({
                content: expect.arrayContaining([
                  expect.objectContaining({
                    type: 'image',
                    attrs: expect.objectContaining({
                      assetId: ASSET_ID,
                      src: ASSET_URL,
                      alt: 'diagram.png',
                    }),
                  }),
                ]),
              }),
            }),
          ),
        SAVE_TIMEOUT,
      );
      expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
    });

    it('inserts other files as download links', async () => {
      const api = setup();
      api.uploadAsset.mockResolvedValue(
        asset({ filename: 'report.pdf', mimeType: 'application/pdf' }),
      );
      await userEvent.upload(
        await screen.findByTestId('Attach file input'),
        new File(['pdf'], 'report.pdf', { type: 'application/pdf' }),
      );
      const link = await within(
        screen.getByLabelText('Page content'),
      ).findByRole('link', { name: 'report.pdf' });
      expect(link).toHaveAttribute('href', ASSET_URL);
    });

    it('uploads pasted and dropped files where they land', async () => {
      const api = setup();
      api.uploadAsset.mockResolvedValue(asset());
      const e = await editor();
      const file = png();

      let handled: boolean | void | undefined;
      act(() => {
        handled = e.view.someProp('handlePaste', f =>
          f(e.view, { clipboardData: { files: [file] } } as any, Slice.empty),
        );
      });
      expect(handled).toBe(true);
      await waitFor(() => expect(api.uploadAsset).toHaveBeenCalledTimes(1));

      // Pasting text without files is left to the editor.
      expect(
        e.view.someProp('handlePaste', f =>
          f(
            e.view,
            { clipboardData: { files: [], getData: () => '' } } as any,
            Slice.empty,
          ),
        ),
      ).toBeFalsy();

      // jsdom has no layout, so say where the drop landed.
      const posAtCoords = jest
        .spyOn(e.view, 'posAtCoords')
        .mockReturnValue({ pos: 0, inside: -1, affinity: 0 });
      const preventDefault = jest.fn();
      act(() => {
        e.view.someProp('handleDrop', f =>
          f(
            e.view,
            {
              dataTransfer: { files: [file] },
              clientX: 12,
              clientY: 34,
              preventDefault,
            } as any,
            Slice.empty,
            false,
          ),
        );
      });
      expect(preventDefault).toHaveBeenCalled();
      expect(posAtCoords).toHaveBeenCalledWith({ left: 12, top: 34 });
      await waitFor(() => expect(api.uploadAsset).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(
          within(screen.getByLabelText('Page content')).getAllByRole('img'),
        ).toHaveLength(2),
      );
    });

    it('shows failed uploads, which can be retried or dismissed', async () => {
      const api = setup();
      api.uploadAsset
        .mockRejectedValueOnce(
          await responseError(
            400,
            'InputError',
            'Invalid request: files of type image/png are not allowed',
          ),
        )
        .mockResolvedValueOnce(asset());

      await userEvent.upload(
        await screen.findByTestId('Insert image input'),
        png(),
      );
      expect(
        await screen.findByText(
          'Could not upload diagram.png: Invalid request: files of type image/png are not allowed',
        ),
      ).toBeVisible();
      expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();

      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
      await waitFor(() =>
        expect(
          within(screen.getByLabelText('Page content')).getByRole('img'),
        ).toBeInTheDocument(),
      );
      expect(screen.queryByText(/Could not upload/)).toBeNull();
    });

    it('cancels an upload', async () => {
      const api = setup();
      let signal: AbortSignal | undefined;
      api.uploadAsset.mockImplementation(
        (_pageId, _file, options) =>
          new Promise((_resolve, reject) => {
            signal = options!.signal;
            signal!.addEventListener('abort', () =>
              reject(new DOMException('cancelled', 'AbortError')),
            );
          }),
      );
      await userEvent.upload(
        await screen.findByTestId('Insert image input'),
        png(),
      );
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(signal?.aborted).toBe(true);
      expect(screen.queryByText('Uploading diagram.png')).toBeNull();
      expect(screen.queryByText(/Could not upload/)).toBeNull();
    });

    it('waits for the asset cookie before showing uploaded images', async () => {
      const api = mockPagesApi();
      const cookie = deferred<{ expiresAt: string }>();
      api.issueAssetCookie.mockReturnValue(cookie.promise);
      const page = makePageWithContent(
        { latestRevisionId: 'r1' },
        {
          type: 'doc',
          content: [
            { type: 'image', attrs: { assetId: ASSET_ID, alt: 'Old' } },
          ],
        },
      );
      api.getPage.mockResolvedValue(page);
      renderPages(EDIT_PATH, api);

      await waitFor(() => expect(api.issueAssetCookie).toHaveBeenCalled());
      expect(screen.queryByLabelText('Page content')).toBeNull();
      await act(async () =>
        cookie.resolve({ expiresAt: '2099-01-01T00:00:00.000Z' }),
      );
      const content = await screen.findByLabelText('Page content');
      expect(within(content).getByRole('img', { name: 'Old' })).toHaveAttribute(
        'src',
        ASSET_URL,
      );
    });
  });
});

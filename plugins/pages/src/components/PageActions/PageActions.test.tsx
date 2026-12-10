import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makePage,
  makePageWithContent,
  mockPagesApi,
  renderPages,
  responseError,
} from '../../__testUtils__';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const PARENT_ID = '33333333-3333-4333-8333-333333333333';
const CHILD_ID = '44444444-4444-4444-8444-444444444444';
const NEW_ID = '55555555-5555-4555-8555-555555555555';

/** The pages API with a parent, the page being read, and its child. */
function setup() {
  const api = mockPagesApi();
  const page = makePage({ id: PAGE_ID, title: 'Runbook' });
  api.getPage.mockImplementation(async id =>
    id === NEW_ID
      ? makePageWithContent({ id: NEW_ID, title: 'Escalation' })
      : makePageWithContent({ id: PAGE_ID, title: 'Runbook' }),
  );
  api.listPages.mockResolvedValue({
    items: [
      makePage({ id: PARENT_ID, title: 'Operations' }),
      page,
      makePage({ id: CHILD_ID, title: 'Alerts', parentId: PAGE_ID }),
    ],
  });
  return { api, page };
}

async function openAction(name: string) {
  await userEvent.click(
    await screen.findByRole('button', { name: 'More actions' }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name }));
  return screen.findByRole('dialog');
}

async function chooseParent(dialog: HTMLElement, label: string) {
  await userEvent.click(
    within(dialog).getByRole('button', { name: /Parent page/ }),
  );
  await userEvent.click(await screen.findByRole('option', { name: label }));
}

describe('page actions', () => {
  it('links to the editor', async () => {
    const { api } = setup();
    renderPages(`/pages/${PAGE_ID}`, api);
    expect(await screen.findByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/pages/${PAGE_ID}/edit`,
    );
  });

  it('creates a subpage and opens it in the editor', async () => {
    const { api } = setup();
    api.createPage.mockResolvedValue(
      makePageWithContent({ id: NEW_ID, title: 'Escalation' }),
    );
    renderPages(`/pages/${PAGE_ID}`, api);

    const dialog = await openAction('New subpage');
    expect(
      within(dialog).getByRole('button', { name: /Parent page/ }),
    ).toHaveTextContent('Runbook');
    await userEvent.type(within(dialog).getByLabelText(/Title/), 'Escalation');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create' }),
    );

    expect(api.createPage).toHaveBeenCalledWith({
      title: 'Escalation',
      parentId: PAGE_ID,
    });
    expect(await screen.findByLabelText('Page content')).toBeInTheDocument();
    expect(api.getPage).toHaveBeenLastCalledWith(NEW_ID);
  });

  it('moves the page, offering neither it nor the pages under it', async () => {
    const { api, page } = setup();
    api.updatePage.mockResolvedValue({ ...page, parentId: PARENT_ID });
    renderPages(`/pages/${PAGE_ID}`, api);

    const dialog = await openAction('Move');
    await userEvent.click(
      within(dialog).getByRole('button', { name: /Parent page/ }),
    );
    const options = (await screen.findAllByRole('option')).map(
      option => option.textContent,
    );
    expect(options).toEqual(['None (top level)', 'Operations']);
    await userEvent.click(screen.getByRole('option', { name: 'Operations' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }));

    expect(api.updatePage).toHaveBeenCalledWith(PAGE_ID, {
      parentId: PARENT_ID,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // The page and tree are loaded again to show the move.
    await waitFor(() => expect(api.listPages).toHaveBeenCalledTimes(2));
  });

  it('moves a page to the top level', async () => {
    const { api } = setup();
    api.getPage.mockResolvedValue(
      makePageWithContent({ id: CHILD_ID, title: 'Alerts', parentId: PAGE_ID }),
    );
    api.updatePage.mockResolvedValue(
      makePage({ id: CHILD_ID, title: 'Alerts' }),
    );
    renderPages(`/pages/${CHILD_ID}`, api);

    const dialog = await openAction('Move');
    await chooseParent(dialog, 'None (top level)');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(api.updatePage).toHaveBeenCalledWith(CHILD_ID, { parentId: null });
  });

  it('deletes the page and returns to the page list', async () => {
    const { api } = setup();
    api.deletePage.mockResolvedValue(undefined);
    renderPages(`/pages/${PAGE_ID}`, api);

    const dialog = await openAction('Delete');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Delete' }),
    );

    expect(api.deletePage).toHaveBeenCalledWith(PAGE_ID);
    expect(
      await screen.findByRole('button', { name: 'New page' }),
    ).toBeVisible();
  });

  it('explains why a page with subpages cannot be deleted', async () => {
    const { api } = setup();
    api.deletePage.mockRejectedValue(
      await responseError(
        409,
        'ConflictError',
        'Page has child pages; delete or move them first',
      ),
    );
    renderPages(`/pages/${PAGE_ID}`, api);

    const dialog = await openAction('Delete');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Delete' }),
    );
    expect(
      await within(dialog).findByText(
        'Could not delete the page: Page has child pages; delete or move them first',
      ),
    ).toBeVisible();
  });

  it('creates a top-level page from the page list', async () => {
    const api = mockPagesApi();
    api.createPage.mockResolvedValue(
      makePageWithContent({ id: NEW_ID, title: 'Welcome' }),
    );
    api.getPage.mockResolvedValue(
      makePageWithContent({ id: NEW_ID, title: 'Welcome' }),
    );
    renderPages('/pages', api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'New page' }),
    );
    const dialog = await screen.findByRole('dialog');
    const create = within(dialog).getByRole('button', { name: 'Create' });
    expect(create).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/Title/), 'Welcome');
    await userEvent.click(create);

    expect(api.createPage).toHaveBeenCalledWith({
      title: 'Welcome',
      parentId: undefined,
    });
    expect(await screen.findByLabelText('Page content')).toBeInTheDocument();
  });

  it('publishes the latest revision and shows the page as published', async () => {
    const { api, page } = setup();
    api.getPage.mockResolvedValueOnce(
      makePageWithContent({ id: PAGE_ID, title: 'Runbook' }, undefined, true),
    );
    api.publishPage.mockResolvedValue(page);
    renderPages(`/pages/${PAGE_ID}`, api);

    expect(await screen.findByText('Unpublished changes')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(api.publishPage).toHaveBeenCalledWith(PAGE_ID);
    expect(await screen.findByText('Published')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('unpublishes the page after asking', async () => {
    const { api, page } = setup();
    api.unpublishPage.mockResolvedValue({
      ...page,
      status: 'draft',
      publishedRevisionId: null,
    });
    renderPages(`/pages/${PAGE_ID}`, api);

    const dialog = await openAction('Unpublish');
    api.getPage.mockResolvedValue(
      makePageWithContent(
        { id: PAGE_ID, status: 'draft', publishedRevisionId: null },
        undefined,
        true,
      ),
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Unpublish' }),
    );

    expect(api.unpublishPage).toHaveBeenCalledWith(PAGE_ID);
    expect(await screen.findByText('Draft')).toBeVisible();
  });

  it('offers unpublishing only for published pages', async () => {
    const { api } = setup();
    api.getPage.mockResolvedValue(
      makePageWithContent(
        { id: PAGE_ID, status: 'draft', publishedRevisionId: null },
        undefined,
        true,
      ),
    );
    renderPages(`/pages/${PAGE_ID}`, api);

    await userEvent.click(
      await screen.findByRole('button', { name: 'More actions' }),
    );
    expect(
      await screen.findByRole('menuitem', { name: 'History' }),
    ).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Unpublish' })).toBeNull();
  });

  it('links to the history', async () => {
    const { api } = setup();
    renderPages(`/pages/${PAGE_ID}`, api);
    await userEvent.click(
      await screen.findByRole('button', { name: 'More actions' }),
    );
    expect(
      await screen.findByRole('menuitem', { name: 'History' }),
    ).toHaveAttribute('href', `/pages/${PAGE_ID}/history`);
  });
});

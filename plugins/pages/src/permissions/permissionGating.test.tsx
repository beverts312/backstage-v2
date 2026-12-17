import {
  pagesPageCreatePermission,
  pagesPageDeletePermission,
  pagesPageManageAccessPermission,
  pagesPagePublishPermission,
  pagesPageUpdatePermission,
} from '@beverts312/backstage-plugin-pages-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makePage,
  makePageWithContent,
  mockPagesApi,
  renderPages,
} from '../__testUtils__';

const PAGE_ID = '11111111-1111-4111-8111-111111111111';

const CREATE = pagesPageCreatePermission.name;
const UPDATE = pagesPageUpdatePermission.name;
const PUBLISH = pagesPagePublishPermission.name;
const DELETE = pagesPageDeletePermission.name;
const MANAGE = pagesPageManageAccessPermission.name;

/** A page with changes readers do not see yet, so Publish could show. */
function setup() {
  const api = mockPagesApi();
  api.getPage.mockResolvedValue(
    makePageWithContent({ id: PAGE_ID }, undefined, true),
  );
  api.listPages.mockResolvedValue({ items: [makePage({ id: PAGE_ID })] });
  return api;
}

/**
 * Renders `path`, denying `deny`, and waits until the plugin has its answer
 * to `last`, so that controls it hides are hidden for that reason.
 */
async function renderAnswered(
  path: string,
  deny: string[],
  last: string,
  api = setup(),
) {
  const asked = jest.fn();
  const rendered = renderPages(path, api, { deny, onAuthorize: asked });
  await waitFor(() => expect(asked).toHaveBeenCalledWith(last));
  await act(async () => {});
  return rendered;
}

async function menuItems() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'More actions' }),
  );
  const menu = await screen.findByRole('menu');
  return within(menu)
    .getAllByRole('menuitem')
    .map(item => item.textContent);
}

describe('permission-aware controls', () => {
  it('shows a page admin every action', async () => {
    renderPages(`/pages/${PAGE_ID}`, setup());
    expect(
      await screen.findByRole('button', { name: 'Publish' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Edit' })).toBeVisible();
    expect(await menuItems()).toEqual([
      'History',
      'New subpage',
      'Move',
      'Labels',
      'Share',
      'Unpublish',
      'Delete',
    ]);
  });

  it('shows an editor editing actions only', async () => {
    renderPages(`/pages/${PAGE_ID}`, setup(), {
      deny: [PUBLISH, DELETE, MANAGE],
    });
    expect(await screen.findByRole('link', { name: 'Edit' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(await menuItems()).toEqual([
      'History',
      'New subpage',
      'Move',
      'Labels',
    ]);
  });

  it('shows a reader no actions', async () => {
    await renderAnswered(
      `/pages/${PAGE_ID}`,
      [CREATE, UPDATE, PUBLISH, DELETE, MANAGE],
      MANAGE,
    );
    expect(
      await screen.findByText('Runbook', { selector: 'h1' }),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('offers new pages only to users who may create them', async () => {
    const api = setup();
    const { unmount } = renderPages('/pages', api);
    expect(
      await screen.findByRole('button', { name: 'New page' }),
    ).toBeVisible();
    unmount();

    await renderAnswered('/pages', [CREATE], CREATE, api);
    expect(await screen.findByText('Runbook')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'New page' })).toBeNull();
  });

  it('shows only the history actions the user may take', async () => {
    const api = setup();
    api.listRevisions.mockResolvedValue({
      items: [
        {
          id: `rev-${PAGE_ID}`,
          pageId: PAGE_ID,
          title: 'Runbook',
          authorRef: 'user:default/alice',
          message: null,
          createdAt: '2026-11-02T10:00:00.000Z',
        },
        {
          id: 'older',
          pageId: PAGE_ID,
          title: 'Runbook',
          authorRef: 'user:default/alice',
          message: null,
          createdAt: '2026-11-01T10:00:00.000Z',
        },
      ],
    });
    api.getRevision.mockImplementation(async (_page, id) => ({
      id,
      pageId: PAGE_ID,
      title: 'Runbook',
      authorRef: 'user:default/alice',
      message: null,
      createdAt: '2026-11-01T10:00:00.000Z',
      content: { type: 'doc', content: [] },
    }));
    renderPages(`/pages/${PAGE_ID}/history/older`, api, { deny: [PUBLISH] });
    expect(
      await screen.findByRole('button', { name: 'Restore' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Publish this revision' }),
    ).toBeNull();
  });

  it('keeps users who may not edit out of the editor and history', async () => {
    const api = setup();
    const { unmount } = renderPages(`/pages/${PAGE_ID}/edit`, api, {
      deny: [UPDATE],
    });
    expect(await screen.findByText("You can't edit this page")).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Back to the page' }),
    ).toHaveAttribute('href', `/pages/${PAGE_ID}`);
    unmount();

    renderPages(`/pages/${PAGE_ID}/history`, api, { deny: [UPDATE] });
    expect(
      await screen.findByText("You can't see this page's history"),
    ).toBeVisible();
  });
});
